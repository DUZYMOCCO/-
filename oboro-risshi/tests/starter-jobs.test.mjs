import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { STAGES } from '../js/data.js';
import {
  createInitialSave,
  normalizeSave,
  computePlayerStats,
  SAVE_VERSION,
} from '../js/rules.js?v=44';
import { BattleWorld } from '../js/world.js?v=50';
import { OboroApp } from '../js/ui.js?v=61';
import { BattleReplay, captureBattleView } from '../js/battle-replay.js?v=35';
import { storage } from '../../common/js/storage.js';
import {
  HERO_CLASSES,
  HERO_CLASS_IDS,
  HERO_CLASS_LABELS,
  DEFAULT_HERO_CLASS,
  heroClassDef,
  heroClassOf,
  isHeroClassId,
  canEquipGear,
  assignGear,
  forgeGear,
  GEAR_ITEMS,
  emptyEquipment,
} from '../js/gear.js?v=6';
import {
  HERO_KIT_GEOMETRY,
  heroKitFor,
  heroHandPoint,
  heroReleasePoint,
  equippedGearVisuals,
} from '../js/hero-kit.js?v=5';
import { heroSlashCell } from '../js/slash-timing.js?v=9';

const keep = (v) => JSON.parse(JSON.stringify(v));
const DT = 0.05;

function fakeEl(tag = 'div') {
  const classes = new Set();
  const el = {
    tagName: tag,
    children: [],
    className: '',
    textContent: '',
    hidden: false,
    disabled: false,
    dataset: {},
    style: { setProperty() {} },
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
    setAttribute(name, value) { this.attrs = this.attrs || {}; this.attrs[name] = value; },
    replaceChildren(...kids) { this.children = kids; },
    append(...kids) { this.children.push(...kids); },
    appendChild(kid) { this.children.push(kid); return kid; },
    addEventListener(type, fn) { (this.listeners ||= {})[type] = fn; },
    click() { this.listeners?.click?.({ target: this }); },
    focus() { this.focused = true; },
    isConnected: true,
    querySelector() { return null; },
  };
  let html = '';
  Object.defineProperty(el, 'innerHTML', {
    get() { return html; },
    set(v) { html = v; if (v === '') el.children = []; },
  });
  return el;
}

function actionBtn() {
  const icon = fakeEl('span');
  const label = fakeEl('span');
  const btn = fakeEl('button');
  btn.querySelector = (sel) => sel === '.ob-act-icon' ? icon : sel === '.ob-act-label' ? label : null;
  btn._icon = icon;
  btn._label = label;
  return btn;
}

function jobApp() {
  const nodes = Object.fromEntries(
    ['#ob-job-grid', '#ob-job-detail', '#ob-job-confirm', '#ob-job-msg', '#ob-btn-start', '#ob-btn-quick-play']
      .map(id => [id, fakeEl()]),
  );
  const app = Object.create(OboroApp.prototype);
  app.container = { querySelector: (sel) => nodes[sel] || null, querySelectorAll: () => [] };
  app.el = { modalJob: fakeEl(), btnSlash: actionBtn(), btnTalisman: actionBtn() };
  app.save = createInitialSave();
  app.world = null;
  app.needsJobPick = true;
  app.jobChoice = null;
  app.jobNotice = '';
  return { app, nodes };
}

function readyWorld(heroClass) {
  const save = createInitialSave(heroClass);
  const world = new BattleWorld(STAGES[0], save);
  world.state = 'playing';
  world.enemies = [];
  world.rifts = [];
  world.slashes = [];
  world.projectiles = [];
  world.smokeClouds = [];
  world.allies = [];
  world.player.x = 500;
  world.player.y = 500;
  world.player.facingAngle = 0;
  world.player.facingX = 1;
  return world;
}

function dummyEnemy(x, y, { hp = 100, isYokai = false } = {}) {
  return {
    id: 'e1', alive: true, x, y, radius: 16, hp, maxHp: hp,
    isYokai, isBoss: false, ward: 0, maxWard: 0, brokenTimer: 0,
    kbX: 0, kbY: 0, hurtFlash: 0, atk: 10, atkCooldown: 1, atkRange: 30,
    speed: 70, typeId: 'ashigaru', name: '敵', merit: 10,
    color: '#333', trim: '#f00', weapon: 'katana',
    walkPhase: 0, swingAnim: 0, facingX: -1, facingAngle: Math.PI,
    disruptedTimer: 0, slowTimer: 0, slowFactor: 1, targetId: null, retargetTimer: 0,
  };
}

test('hero class metadata is data-driven with stable IDs for the four starter jobs', () => {
  assert.deepEqual([...HERO_CLASS_IDS], ['soldier', 'archer', 'caster', 'shinobi']);
  assert.equal(DEFAULT_HERO_CLASS, 'soldier');
  assert.deepEqual(HERO_CLASS_LABELS, { soldier: '兵士', archer: '弓兵', caster: '法力使い', shinobi: '忍者' });
  assert.equal(HERO_CLASSES.caster.label, '法力使い');
  assert.equal(HERO_CLASSES.caster.title, '陰陽師');
  for (const id of HERO_CLASS_IDS) {
    const def = heroClassDef(id);
    assert.equal(def.id, id);
    assert.ok(def.label && def.blurb && def.weapon && def.weaponLabel);
    assert.ok(def.primaryLabel && def.primaryIcon && def.secondaryLabel && def.secondaryIcon);
    assert.ok(def.baseHp > 0 && def.baseAtk > 0);
    assert.ok(def.kit && def.kit.primary && def.kit.secondary);
    assert.equal(isHeroClassId(id), true);
  }
  assert.equal(isHeroClassId('future_class'), false);
  assert.equal(heroClassDef('future_class').id, 'soldier');
  // Distinct primary mechanics, not one slash with four labels.
  assert.deepEqual(HERO_CLASS_IDS.map(id => HERO_CLASSES[id].kit.primary.type), ['slash', 'arrow', 'ofuda', 'throw']);
  assert.equal(HERO_CLASSES.shinobi.kit.primary.weapon, 'shuriken');
  assert.equal(HERO_CLASSES.shinobi.kit.secondary.type, 'smoke_step');
});

test('fresh save keeps the old schema/roster and only new-game creation picks a class; legacy saves never reclass', () => {
  const base = createInitialSave();
  assert.equal(base.version, SAVE_VERSION);
  assert.equal(base.heroClass, 'soldier');
  assert.deepEqual(base.equipment, emptyEquipment());
  assert.deepEqual(base.recruitOffers, []);
  assert.equal(base.roster.length, 12);
  for (const id of HERO_CLASS_IDS) {
    const fresh = createInitialSave(id);
    assert.equal(fresh.heroClass, id);
    assert.deepEqual(fresh.roster, base.roster, 'roster stays unchanged across chosen classes');
    assert.deepEqual(fresh.materials, base.materials);
    assert.deepEqual(fresh.skills, base.skills);
  }
  assert.equal(createInitialSave('future_class').heroClass, 'soldier');

  // Old saves (missing heroClass, v4 shape) keep everything and default to soldier without writes.
  const legacyRaw = {
    version: 4, merit: 321, battlesSurvived: 4, clearedStages: [1],
    materials: { forgeScrap: 7 },
    skills: { bu_blade: 2, hou_ward: 1 },
    roster: base.roster.map((p, i) => ({ ...p, survived: i % 3, kills: i, maxHp: 94, atk: 9, equipment: undefined })),
  };
  const legacy = normalizeSave(legacyRaw);
  assert.equal(legacy.heroClass, 'soldier');
  assert.equal(legacy.merit, 321);
  assert.equal(legacy.materials.forgeScrap, 7);
  assert.equal(legacy.skills.bu_blade, 2);
  assert.equal(legacy.roster.length, 12);
  assert.deepEqual(legacy.equipment, emptyEquipment());

  // Saved non-soldier classes and kits survive normalize/reload byte-for-byte.
  for (const id of ['archer', 'caster', 'shinobi']) {
    const picked = createInitialSave(id);
    picked.merit = 888;
    picked.battlesSurvived = 9;
    picked.equipment.torso = { itemId: 'torso_light_robe', quality: 2 };
    picked.gearBag = [{ itemId: 'head_linen_band', quality: 3 }];
    picked.skills.bu_blade = 3;
    picked.roster[0].survived = 5;
    const reloaded = normalizeSave(keep(picked));
    assert.equal(reloaded.heroClass, id);
    assert.deepEqual(reloaded.equipment, picked.equipment);
    assert.deepEqual(reloaded.gearBag, picked.gearBag);
    assert.deepEqual(reloaded.skills, picked.skills);
    assert.equal(reloaded.roster.length, picked.roster.length);
    for (let i = 0; i < picked.roster.length; i++) {
      assert.equal(reloaded.roster[i].id, picked.roster[i].id);
      assert.equal(reloaded.roster[i].name, picked.roster[i].name);
      assert.equal(reloaded.roster[i].weapon, picked.roster[i].weapon);
      assert.equal(reloaded.roster[i].survived, picked.roster[i].survived);
      assert.deepEqual(reloaded.roster[i].appearance, picked.roster[i].appearance);
      assert.equal(reloaded.roster[i].epithet, reloaded.roster[i].survived >= 3 ? '古参の' : '');
    }
    assert.equal(reloaded.merit, 888);
  }
  // Unknown future class stays preserved in the save.
  const future = normalizeSave({ ...createInitialSave(), heroClass: 'future_class' });
  assert.equal(future.heroClass, 'future_class');
  const world = new BattleWorld(STAGES[0], future);
  assert.equal(world.player.heroClass, 'soldier', 'unknown save runs and renders the complete old soldier kit');
  assert.equal(world.stats.heroClass, 'soldier');
  assert.equal(world.save.heroClass, 'future_class');

});

test('loadSave distinguishes no prior save from legacy/existing saves without writing', () => {
  const originalGet = storage.get;
  const originalSet = storage.set;
  let writes = 0;
  try {
    storage.set = () => { writes++; return true; };
    const proto = Object.create(OboroApp.prototype);
    storage.get = () => null;
    const none = proto.loadSave();
    assert.equal(none.hasSave, false);
    assert.equal(none.save.heroClass, 'soldier');
    assert.equal(writes, 0, 'first launch does not write before confirmation');

    storage.get = () => ({ merit: 50, battlesSurvived: 2, roster: createInitialSave().roster });
    const legacy = proto.loadSave();
    assert.equal(legacy.hasSave, true, 'legacy save suppresses the first-run picker');
    assert.equal(legacy.save.heroClass, 'soldier');
    assert.equal(legacy.save.merit, 50);

    storage.get = () => ({ ...createInitialSave('shinobi'), merit: 77 });
    const saved = proto.loadSave();
    assert.equal(saved.hasSave, true);
    assert.equal(saved.save.heroClass, 'shinobi');
    assert.equal(saved.save.merit, 77);
    assert.equal(writes, 0, 'existing saves load without a forced write/reclass');
  } finally {
    storage.get = originalGet;
    storage.set = originalSet;
  }
});

test('first-run job picker requires tap choice and confirm; failed write changes nothing and retry succeeds once', () => {
  const originalSet = storage.set;
  const previousDocument = globalThis.document;
  try {
    globalThis.document = { createElement: (tag) => fakeEl(tag) };
    const { app, nodes } = jobApp();
    const writes = [];
    let allow = false;
    storage.set = (key, value) => { writes.push({ key, value: keep(value) }); return allow; };

    assert.equal(app.openJobPickerIfNeeded(), true);
    assert.equal(app.el.modalJob.classList.contains('oboro-hidden'), false);
    assert.equal(nodes['#ob-job-grid'].children.length, 4);
    assert.deepEqual(nodes['#ob-job-grid'].children.map(b => b.dataset.heroClass), ['soldier', 'archer', 'caster', 'shinobi']);
    assert.ok(nodes['#ob-job-grid'].children.some(b => b.children.some(c => c.textContent.includes('陰陽師'))));
    assert.equal(nodes['#ob-job-confirm'].disabled, true, 'confirm is disabled until a choice is tapped');
    assert.equal(app.confirmJobChoice(), false, 'cannot confirm without a choice');
    assert.equal(writes.length, 0);

    // Tap a class card (real button click path).
    const casterBtn = nodes['#ob-job-grid'].children.find(b => b.dataset.heroClass === 'caster');
    casterBtn.click();
    assert.equal(app.jobChoice, 'caster');
    assert.equal(nodes['#ob-job-confirm'].disabled, false);
    assert.match(nodes['#ob-job-detail'].textContent, /法力使い/);
    assert.match(nodes['#ob-job-detail'].textContent, /陰陽師/);
    const selected = nodes['#ob-job-grid'].children.find(b => b.dataset.heroClass === 'caster');
    assert.equal(selected.attrs['aria-checked'], 'true');
    assert.equal(selected.classList.contains('selected'), true);

    // Failed localStorage write: no mutation, no dismissal, no false success; same choice retryable.
    assert.equal(app.confirmJobChoice(), false);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].key, 'oboro_risshi_save_v1');
    assert.equal(writes[0].value.heroClass, 'caster');
    assert.equal(app.save.heroClass, 'soldier', 'save object is not replaced on failed write');
    assert.equal(app.needsJobPick, true);
    assert.equal(app.el.modalJob.classList.contains('oboro-hidden'), false);
    assert.match(nodes['#ob-job-msg'].textContent, /保存に失敗/);
    assert.equal(app.jobChoice, 'caster', 'selection stays so retry cannot reroll');
    assert.equal(app.confirmJobChoice(), false);
    assert.equal(writes.length, 2);
    assert.deepEqual(writes[1].value, writes[0].value);

    // Non-boolean truthy storage result is still failure.
    allow = 'true';
    assert.equal(app.confirmJobChoice(), false);
    assert.equal(writes.length, 3);
    assert.equal(app.save.heroClass, 'soldier');
    assert.equal(app.needsJobPick, true);

    allow = true;
    assert.equal(app.confirmJobChoice(), true);
    assert.equal(writes.length, 4);
    assert.equal(app.save.heroClass, 'caster');
    assert.equal(app.save.roster.length, 12);
    assert.equal(app.needsJobPick, false);
    assert.equal(app.el.modalJob.classList.contains('oboro-hidden'), true);
    assert.equal(app.el.btnSlash._label.textContent, '符');
    assert.equal(app.el.btnTalisman._label.textContent, '破魔符');
    // Double confirm after success writes nothing and never reclasses.
    assert.equal(app.confirmJobChoice(), false);
    assert.equal(writes.length, 4);
    assert.equal(app.selectJobChoice('archer'), false);
    assert.equal(app.save.heroClass, 'caster');

    // Reload sees the saved class and does not reopen the picker.
    const { app: app2, nodes: nodes2 } = jobApp();
    app2.save = normalizeSave(keep(writes[3].value));
    app2.needsJobPick = false;
    assert.equal(app2.openJobPickerIfNeeded(), false);
    assert.equal(nodes2['#ob-job-grid'].children.length, 0);
    assert.equal(app2.save.heroClass, 'caster');
  } finally {
    storage.set = originalSet;
    if (previousDocument === undefined) delete globalThis.document; else globalThis.document = previousDocument;
  }
});

test('picker markup is metadata-driven and never uses recruit faces or fake completion', async () => {
  const [ui, css] = await Promise.all([
    readFile(new URL('../js/ui.js', import.meta.url), 'utf8'),
    readFile(new URL('../css/oboro-risshi.css', import.meta.url), 'utf8'),
  ]);
  assert.match(ui, /id="ob-modal-job" role="dialog" aria-modal="true" aria-labelledby="ob-job-title"/);
  assert.match(ui, /id="ob-job-grid" role="radiogroup"/);
  assert.match(ui, /id="ob-job-confirm" type="button" disabled>この職で始める/);
  assert.match(ui, /for \(const id of HERO_CLASS_IDS\)/);
  assert.match(ui, /if \(!this\.needsJobPick \|\| !isHeroClassId\(this\.jobChoice\)\) return false;/);
  assert.match(ui, /createInitialSave\(this\.jobChoice\)/);
  assert.match(ui, /commitCampTransaction\(this\.save, nextSave, \(save\) => storage\.set\(SAVE_KEY, save\)\)/);
  assert.match(ui, /保存に失敗しました（職はまだ決まっていません）/);
  const jobModal = ui.slice(ui.indexOf('id="ob-modal-job"'), ui.indexOf('id="ob-modal-peer"'));
  assert.doesNotMatch(jobModal, /recruit-portrait|recruits-|setRecruitPortrait/);
  const jobRender = ui.slice(ui.indexOf('renderJobPicker()'), ui.indexOf('openJobPickerIfNeeded()'));
  assert.doesNotMatch(jobRender, /recruit|portrait/i);
  assert.match(css, /\.ob-job-option \{[\s\S]*?min-height: 64px;/);
  assert.match(css, /\.oboro-root:has\(#ob-modal-job:not\(\.oboro-hidden\)\) \{\s*touch-action: pan-y;/);
});

test('soldier keeps old melee slash behavior; archer, caster and shinobi fire distinct real projectiles', () => {
  // Soldier: existing wind-up + contact + slash arc, no projectile.
  const soldier = readyWorld('soldier');
  assert.equal(soldier.triggerSlash(), true);
  assert.ok(soldier.player.slashAnim > 0 && soldier.player.pendingSlash === 0);
  assert.equal(soldier.player.actionAnim, 0);
  soldier.updatePlayer(0.03);
  assert.equal(soldier.slashes.length, 0);
  soldier.updatePlayer(0.14);
  assert.equal(soldier.slashes.length, 1);
  assert.equal(soldier.projectiles.length, 0);

  // Archer: real arrow aimed at the target, released from the bow point, moderate range 250.
  const archer = readyWorld('archer');
  const enemyA = dummyEnemy(700, 420);
  archer.enemies = [enemyA];
  assert.equal(archer.triggerSlash(), true);
  assert.equal(archer.player.slashAnim, 0, 'archer never enters the sword pose');
  assert.equal(archer.player.pendingSlash, null);
  assert.ok(archer.player.actionAnim > 0);
  assert.equal(archer.projectiles.length, 0, 'waits for the draw release');
  archer.updatePlayer(0.11);
  assert.equal(archer.projectiles.length, 1);
  const arrow = archer.projectiles[0];
  assert.equal(arrow.kind, 'arrow');
  assert.equal(arrow.owner, 'player');
  assert.equal(arrow.heroPrimary, 'arrow');
  assert.equal(arrow.dmg, computePlayerStats(createInitialSave('archer')).slashDmg);
  const relA = heroReleasePoint('archer', archer.player.x, archer.player.y, archer.player.facingX);
  assert.ok(Math.abs(arrow.x - relA.x) < 1e-6 && Math.abs(arrow.y - relA.y) < 1e-6, 'spawn matches release point');
  assert.ok(Math.hypot(arrow.vx, arrow.vy) <= 430.01 && Math.hypot(arrow.vx, arrow.vy) >= 429.99);
  assert.ok(arrow.vx > 0 && arrow.vy < 0, 'aims at the target above-right');
  assert.ok(arrow.life >= 250 / 430 && arrow.life < 250 / 430 + 0.2, 'moderate range');
  const arrowDmg = arrow.dmg;
  const arrowLife = arrow.life;
  for (let i = 0; i < 8; i++) archer.updateProjectiles(DT);
  assert.ok(enemyA.hp < 100, 'arrow actually hits and damages');

  // Facing left mirrors the release point and velocity.
  const archerL = readyWorld('archer');
  archerL.player.facingAngle = Math.PI;
  archerL.enemies = [dummyEnemy(300, 500)];
  assert.equal(archerL.triggerSlash(), true);
  archerL.updatePlayer(0.11);
  assert.equal(archerL.projectiles[0].vx < 0, true);
  const relL = heroReleasePoint('archer', archerL.player.x, archerL.player.y, -1);
  assert.ok(Math.abs(archerL.projectiles[0].x - relL.x) < 1e-6);

  // Caster: light straight ofuda counts as spirit damage; the separate costly cast can home.
  const caster = readyWorld('caster');
  const enemyC = dummyEnemy(650, 500);
  caster.enemies = [enemyC];
  assert.equal(caster.triggerSlash(), true);
  caster.updatePlayer(0.12);
  assert.equal(caster.projectiles.length, 1);
  const ofuda = caster.projectiles[0];
  assert.equal(ofuda.kind, 'talisman');
  assert.equal(ofuda.owner, 'player');
  assert.equal(ofuda.focused, true);
  assert.equal(ofuda.heroPrimary, 'ofuda');
  assert.equal(ofuda.targetId, null);
  assert.equal(ofuda.dmg, Math.round(computePlayerStats(createInitialSave('caster')).talismanDmg * .78));
  const relC = heroReleasePoint('caster', caster.player.x, caster.player.y, caster.player.facingX);
  assert.ok(Math.abs(ofuda.x - relC.x) < 1e-6 && Math.abs(ofuda.y - relC.y) < 1e-6);
  const targetPosBefore = { x: enemyC.x, y: enemyC.y };
  for (let i = 0; i < 8; i++) caster.updateProjectiles(DT);
  assert.ok(enemyC.hp < 100, 'ofuda hits');
  assert.equal(enemyC.hp, 96, 'spirit damage stays weak vs humans');
  assert.ok(targetPosBefore.x === 650);
  const soldierStats = computePlayerStats(createInitialSave('soldier'));
  const casterStats = computePlayerStats(createInitialSave('caster'));
  assert.ok(casterStats.barrierHeal > soldierStats.barrierHeal);
  assert.ok(casterStats.barrierRadius > soldierStats.barrierRadius);
  assert.ok(casterStats.barrierCost < soldierStats.barrierCost);
  caster.player.hp = 10;
  caster.player.spirit = 100;
  const ally = { alive: true, x: 540, y: 500, hp: 20, maxHp: 100, fearTimer: 1, inspiredTimer: 0 };
  caster.allies = [ally];
  assert.equal(caster.triggerBarrier(), true);
  assert.equal(caster.player.hp, 10 + casterStats.barrierHeal);
  assert.ok(ally.hp > 20 && ally.fearTimer === 0 && ally.inspiredTimer > 0, 'caster ward heals and rallies allies');
  assert.equal(caster.barriers.length, 1);

  // Shinobi: weaker, shorter real throw, plus a modest smoke step/control with no invulnerability.
  const shinobi = readyWorld('shinobi');
  const enemyS = dummyEnemy(600, 500);
  shinobi.enemies = [enemyS];
  assert.equal(shinobi.triggerSlash(), true);
  shinobi.updatePlayer(0.07);
  assert.equal(shinobi.projectiles.length, 1);
  const shuriken = shinobi.projectiles[0];
  assert.equal(shuriken.kind, 'shuriken');
  assert.equal(shuriken.owner, 'player');
  assert.equal(shuriken.heroPrimary, 'throw');
  assert.equal(shuriken.dmg, Math.round(computePlayerStats(createInitialSave('shinobi')).slashDmg * HERO_CLASSES.shinobi.kit.primary.dmgMult));
  assert.ok(shuriken.dmg < arrowDmg, 'ninja throw is weaker than the archer arrow');
  assert.ok(shuriken.life < arrowLife, 'ninja throw is shorter-range than the archer arrow');
  assert.ok(HERO_CLASSES.shinobi.kit.primary.range < HERO_CLASSES.archer.kit.primary.range);
  assert.deepEqual([shuriken.x,shuriken.y],[shinobi.player.x,shinobi.player.y],'collision moves in the ground plane');
  assert.ok(shuriken.ninjaLaunch,'hand draw origin survives separately');
  for (let i = 0; i < 6; i++) shinobi.updateProjectiles(DT);
  assert.ok(enemyS.hp < 100, 'shuriken actually hits');

  const smokeWorld = readyWorld('shinobi');
  smokeWorld.player.invuln = 0;
  smokeWorld.enemies = [dummyEnemy(520, 500)];
  const x0 = smokeWorld.player.x;
  assert.equal(smokeWorld.triggerSecondary(), true);
  assert.equal(smokeWorld.player.smokeStepCooldown, 4.5);
  assert.equal(smokeWorld.player.invuln, 0, 'smoke step grants no invulnerability');
  assert.equal(smokeWorld.smokeClouds.length, 1);
  assert.equal(smokeWorld.smokeClouds[0].playerControl, true);
  assert.equal(smokeWorld.triggerSecondary(), false, 'cooldown blocks immediate reuse');
  smokeWorld.updatePlayer(0.14);
  const moved = smokeWorld.player.x - x0;
  assert.ok(moved > 20 && moved < 70, `smoke step stays modest (moved ${moved})`);
  smokeWorld.updateTraps(0.05);
  const controlled = smokeWorld.enemies[0];
  assert.ok(controlled.slowTimer > 0 && controlled.slowFactor <= 0.62, 'smoke slows enemies inside');
  assert.ok(controlled.disruptedTimer > 0, 'smoke briefly delays enemy attacks');
  // Other classes keep their original secondary spirit action.
  const soldierSecondary = readyWorld('soldier');
  soldierSecondary.player.spirit = 50;
  assert.equal(soldierSecondary.triggerSecondary(), true);
  assert.equal(soldierSecondary.projectiles[0].kind, 'talisman');
  assert.equal(soldierSecondary.smokeClouds.length, 0);
});

test('dodge/dash cancels ranged wind-up and works for every class; replay records class pose and gear', () => {
  for (const id of HERO_CLASS_IDS) {
    const w = readyWorld(id);
    assert.equal(w.triggerDash(), true, `${id} keeps dodge`);
    assert.ok(w.player.dashTimer > 0 && w.player.invuln > 0);
    w.updatePlayer(0.05);
    assert.ok(w.player.x > 500, `${id} dash moves`);
  }
  for (const id of ['archer', 'caster', 'shinobi']) {
    const w = readyWorld(id);
    assert.equal(w.triggerSlash(), true);
    assert.equal(w.triggerDash(), true);
    w.updatePlayer(0.2);
    assert.equal(w.projectiles.length, 0, `${id} wind-up cancelled by dodge`);
    assert.equal(w.slashes.length, 0);
    assert.equal(w.player.pendingRelease, null);
    assert.equal(w.player.slashAnim, 0);
  }
  // Replay capture carries the protagonist class pose, release metadata and equipment.
  const save = createInitialSave('archer');
  save.equipment.head = { itemId: 'head_linen_band', quality: 2 };
  const w = new BattleWorld(STAGES[0], save);
  w.state = 'playing';
  w.enemies = [];
  w.allies = [];
  w.player.x = 500; w.player.y = 500;
  assert.equal(w.triggerSlash(), true);
  w.updatePlayer(0.11);
  const replay = new BattleReplay();
  replay.record(w, 0.05, true);
  const view = captureBattleView(w);
  assert.equal(view.stats.heroClass, 'archer');
  assert.equal(view.player.heroClass, 'archer');
  assert.equal(view.player.weapon, 'bow');
  assert.ok(view.player.actionAnim > 0 && view.player.actionDuration > 0);
  assert.equal(view.player.slashAnim, 0);
  assert.equal(view.player.equipment.head.itemId, 'head_linen_band');
  assert.ok(view.projectiles.some(p => p.kind === 'arrow' && p.owner === 'player'));
});

test('pose isolation: only soldier uses sword-strip pose/animation, non-soldiers keep hero face and held item geometry', async () => {
  assert.equal(heroSlashCell(0), -1);
  for (const id of ['archer', 'caster', 'shinobi']) {
    const w = readyWorld(id);
    assert.equal(w.triggerSlash(), true);
    assert.equal(w.player.slashAnim, 0);
    assert.equal(w.player.pendingSlash, null);
    assert.equal(w.player.comboStep, 0);
    assert.equal(heroSlashCell(w.player.slashAnim), -1);
    w.updatePlayer(0.2);
    assert.equal(w.slashes.length, 0, `${id} never spawns a sword slash arc`);
  }
  assert.equal(HERO_KIT_GEOMETRY.soldier.item, 'katana');
  assert.equal(heroKitFor('archer').item, 'bow');
  assert.equal(heroKitFor('caster').item, 'ofuda');
  assert.equal(heroKitFor('shinobi').item, 'shuriken');
  for (const id of ['archer', 'caster', 'shinobi']) {
    const geo = heroKitFor(id);
    const hand = heroHandPoint(id, 100, 200, 1);
    const release = heroReleasePoint(id, 100, 200, 1);
    const dist = Math.hypot(release.x - hand.x, release.y - hand.y);
    assert.ok(dist > 0 && dist <= 10, `${id} release stays close to the hand (${dist})`);
    assert.ok(Math.abs(release.y - hand.y) <= 2, `${id} keeps release at hand height`);
    const mirrored = heroReleasePoint(id, 100, 200, -1);
    assert.ok(Math.abs(mirrored.x - (200 - release.x)) < 1e-9, `${id} mirrors release with facing`);
  }

  const [renderer, sprites, ui] = await Promise.all([
    readFile(new URL('../js/renderer.js', import.meta.url), 'utf8'),
    readFile(new URL('../js/sprites.js', import.meta.url), 'utf8'),
    readFile(new URL('../js/ui.js', import.meta.url), 'utf8'),
  ]);
  assert.match(renderer, /const playerSlash = isPlayer && heroClass === 'soldier';/);
  assert.match(renderer, /const attackCell = isPlayer \? \(playerSlash && !reduced && !flash \? heroSlashCell\(u\.slashAnim\) : -1\)/);
  assert.match(renderer, /isPlayer \? \(playerSlash \? spriteBank\.heroSlash : null\)/);
  assert.match(renderer, /this\.drawHeroKitOverlay\(ctx, u, heroClass,/);
  assert.match(renderer, /this\.drawEquippedGearOverlay\(ctx, u,/);
  assert.match(sprites, /if \(isPlayer\) return 'hero';/);
  assert.doesNotMatch(sprites, /isPlayer\) return 'ally_(?:bow|shinobi|kunoichi)'/);
  // Job picker text/button labels adapt from class metadata rather than four hardcoded swords.
  assert.match(ui, /setBtn\(this\.el\?\.btnSlash, def\.primaryIcon, def\.primaryLabel\)/);
  assert.match(ui, /setBtn\(this\.el\?\.btnTalisman, def\.secondaryIcon, def\.secondaryLabel\)/);
});

test('held equipment visuals appear only for actually equipped valid pieces', () => {
  assert.deepEqual(equippedGearVisuals(null), []);
  assert.deepEqual(equippedGearVisuals(emptyEquipment()), []);
  const partial = { ...emptyEquipment(), head: { itemId: 'head_linen_band', quality: 2 }, waist: { itemId: 'waist_iron_koshiate', quality: 1 } };
  const visuals = equippedGearVisuals(partial);
  assert.equal(visuals.length, 2);
  assert.deepEqual(visuals.map(v => v.slot), ['head', 'waist']);
  assert.deepEqual(visuals.map(v => v.shape), ['band', 'waist']);
  const invalid = {
    head: { itemId: 'head_linen_band', quality: 1 },
    torso: { itemId: 'no_such_item', quality: 3 },
    hand: { itemId: 'torso_iron_do', quality: 3 }, // wrong slot
  };
  assert.deepEqual(equippedGearVisuals(invalid).map(v => v.slot), ['head']);
  // Real battle player carries save equipment, so only worn pieces can render.
  const save = createInitialSave('caster');
  save.equipment.charm = { itemId: 'charm_ward_omamori', quality: 1 };
  const world = new BattleWorld(STAGES[0], save);
  assert.deepEqual(equippedGearVisuals(world.player.equipment).map(v => v.slot), ['charm']);
});

test('class stats progress with existing rank/skill/gear rules and stay capped; gear restrictions block all non-soldiers', () => {
  const baseline = Object.fromEntries(HERO_CLASS_IDS.map(id => [id, computePlayerStats(createInitialSave(id))]));
  assert.equal(baseline.soldier.maxHp, 98);
  assert.equal(baseline.soldier.slashDmg, 17);
  assert.equal(baseline.archer.maxHp, 86);
  assert.equal(baseline.caster.maxHp, 80);
  assert.equal(baseline.shinobi.maxHp, 84);
  assert.ok(baseline.archer.maxHp < baseline.soldier.maxHp, 'protagonist is not all-powerful in every class');

  // Shared gear works for every class and adds the same real stat delta as for soldiers.
  const gearCases = [
    ['torso_light_robe', 'maxHp'],
    ['hand_leather_tekko', 'slashDmg'],
    ['charm_ward_omamori', 'talismanDmg'],
  ];
  for (const [itemId, statKey] of gearCases) {
    const deltas = [];
    for (const id of HERO_CLASS_IDS) {
      const save = { ...createInitialSave(id), gearBag: [{ itemId, quality: 3 }] };
      assert.equal(canEquipGear(itemId, { classId: id }), true);
      const res = assignGear(save, { bagIndex: 0, target: { type: 'hero' } });
      assert.equal(res.ok, true, `${id} can equip shared ${itemId}`);
      const after = computePlayerStats(res.save);
      deltas.push(after[statKey] - baseline[id][statKey]);
      assert.ok(after[statKey] > baseline[id][statKey]);
    }
    assert.ok(deltas.every(d => d === deltas[0]), `${statKey} gear delta matches across classes: ${deltas}`);
  }

  // Soldier-only gear: rejected for archer/caster/shinobi; unknown/unspecified targets also rejected.
  for (const slotItem of ['head_iron_kabuto', 'torso_iron_do', 'hand_iron_tekko', 'foot_iron_suneate', 'waist_iron_koshiate']) {
    assert.equal(canEquipGear(slotItem, { classId: 'soldier' }), true);
    for (const id of ['archer', 'caster', 'shinobi', 'future_class', '']) {
      assert.equal(canEquipGear(slotItem, { classId: id }), false, `${slotItem} rejected for ${id || 'unknown'}`);
    }
    assert.equal(canEquipGear(slotItem, {}), false, 'unspecified target cannot wear restricted gear');
    assert.equal(canEquipGear(slotItem, { type: 'hero' }), false, 'bare hero target cannot bypass class restriction');
    assert.equal(canEquipGear(slotItem, { heroClass: 'archer' }), false);
    assert.equal(canEquipGear(slotItem, { heroClass: 'soldier' }), true);
    for (const id of ['archer', 'caster', 'shinobi']) {
      const save = { ...createInitialSave(id), gearBag: [{ itemId: slotItem, quality: 3 }] };
      const before = keep(save);
      const res = assignGear(save, { bagIndex: 0, target: { type: 'hero' } });
      assert.equal(res.ok, false, `${id} cannot equip ${slotItem}`);
      assert.equal(res.reason, 'incompatible');
      assert.equal(res.save, save);
      assert.deepEqual(save, before, 'failed equip never mutates the save');
      assert.deepEqual(save.equipment, emptyEquipment());
    }
  }

  // Forging/material rules are unchanged for chosen classes; shared gear can be forged then equipped.
  for (const id of ['archer', 'caster', 'shinobi']) {
    const save = { ...createInitialSave(id), materials: { forgeScrap: 5 } };
    const forged = forgeGear(save, 'torso_light_robe', 2);
    assert.equal(forged.ok, true);
    assert.equal(forged.save.materials.forgeScrap, 3);
    assert.equal(assignGear(forged.save, { bagIndex: 0, target: { type: 'hero' } }).ok, true);
  }

  // Rank + skill + gear progression still applies per class, and every combat stat stays <= 1000.
  for (const id of HERO_CLASS_IDS) {
    const base = createInitialSave(id);
    const progressed = {
      ...base,
      battlesSurvived: 240,
      merit: 999999,
      skills: Object.fromEntries(Object.keys(base.skills).map(k => [k, 12])),
      materials: { forgeScrap: 999 },
    };
    let working = progressed;
    for (const itemId of ['head_linen_band', 'torso_light_robe', 'hand_leather_tekko', 'foot_straw_sandals', 'waist_cloth_obi', 'charm_ward_omamori']) {
      working = { ...working, gearBag: [{ itemId, quality: 3 }] };
      const res = assignGear(working, { bagIndex: working.gearBag.length - 1, target: { type: 'hero' } });
      assert.equal(res.ok, true, `${id} fits ${itemId}`);
      working = res.save;
    }
    const stats = computePlayerStats(working);
    assert.ok(stats.maxHp > baseline[id].maxHp && stats.maxHp <= 1000);
    assert.ok(stats.slashDmg > baseline[id].slashDmg && stats.slashDmg <= 1000);
    assert.ok(stats.talismanDmg > baseline[id].talismanDmg && stats.talismanDmg <= 1000);
    for (const key of ['maxHp', 'slashDmg', 'talismanDmg', 'maxSpirit', 'spiritGainPerHit', 'barrierDmg', 'barrierHeal', 'moveSpeed']) {
      assert.ok(Number.isFinite(stats[key]) && stats[key] > 0 && stats[key] <= 1000, `${id}.${key}=${stats[key]}`);
    }
  }
});

test('version, cache manifest and module queries are bumped coherently and include hero-kit.js', async () => {
  const [sw, index, ui, world, rules, renderer, gear, kit, css] = await Promise.all([
    readFile(new URL('../sw-assets.js', import.meta.url), 'utf8'),
    readFile(new URL('../js/index.js', import.meta.url), 'utf8'),
    readFile(new URL('../js/ui.js', import.meta.url), 'utf8'),
    readFile(new URL('../js/world.js', import.meta.url), 'utf8'),
    readFile(new URL('../js/rules.js', import.meta.url), 'utf8'),
    readFile(new URL('../js/renderer.js', import.meta.url), 'utf8'),
    readFile(new URL('../js/gear.js', import.meta.url), 'utf8'),
    readFile(new URL('../js/hero-kit.js', import.meta.url), 'utf8'),
    readFile(new URL('../css/oboro-risshi.css', import.meta.url), 'utf8'),
  ]);
  assert.match(sw, /version: 'v79'/);
  assert.match(sw, /gameVersion: '0\.13\.13'/);
  assert.match(sw, /'js\/hero-kit\.js'/);
  assert.match(index, /ui\.js\?v=79/);
  assert.match(index, /oboro-risshi\.css\?v=79/);
  assert.match(ui, /rules\.js\?v=79/);
  assert.match(ui, /world\.js\?v=79/);
  assert.match(ui, /renderer\.js\?v=79/);
  assert.match(ui, /gear\.js\?v=6/);
  assert.match(ui, /battle-replay\.js\?v=79/);
  assert.match(world, /rules\.js\?v=79/);
  assert.match(world, /gear\.js\?v=6/);
  assert.match(world, /hero-kit\.js\?v=65/);
  assert.match(rules, /gear\.js\?v=6/);
  assert.match(renderer, /hero-kit\.js\?v=65/);
  assert.match(kit, /gear\.js\?v=6/);
  assert.match(gear, /export const HERO_CLASSES = Object\.freeze/);
  assert.match(css, /\.ob-job-option/);
  assert.ok(css.length > 0);
});

test('moving aim does not snap to rear targets, and free ofuda do not home after release', () => {
  const w = readyWorld('caster');
  const enemy = dummyEnemy(460, 500);
  w.enemies = [enemy];
  w.input.mx = 1;
  w.player.facingAngle = Math.PI;
  assert.ok(w.triggerSlash());
  assert.equal(w.player.facingX, 1);
  assert.equal(w.triggerSlash(), false, 'windup blocks repeat');
  w.input.mx = 0;
  w.updatePlayer(.12);
  const shot = w.projectiles[0];
  const heading = [shot.vx, shot.vy];
  assert.ok(heading[0] > 0, 'forwards along intended movement, away from hostile behind');
  enemy.x = 640; enemy.y = 400;
  w.updateProjectiles(.05);
  assert.deepEqual([shot.vx,shot.vy], heading, 'a normal cast does not bend toward a shifted hostile');
  assert.equal(w.triggerSlash(), false, 'cooldown survives release');
  assert.ok(w.triggerTalisman(), 'paid cast remains distinct');
  assert.ok(w.projectiles.some(pr => !pr.heroPrimary && pr.targetId === enemy.id));
});

test('release shares the planted hand on the frame that movement completes', () => {
  const w = readyWorld('archer');
  w.input.mx = 1;
  const startX = w.player.x;
  assert.ok(w.triggerSlash());
  for (let i = 0; i < 8; i++) w.updatePlayer(1/60);
  const arrow = w.projectiles[0];
  assert.ok(w.player.x > startX);
  // The projectile was emitted on the previous tick; subtract one movement tick.
  const hand = heroReleasePoint('archer', w.player.x - w.stats.moveSpeed / 60, w.player.y, 1);
  assert.ok(Math.abs(arrow.x - hand.x) < .001 && Math.abs(arrow.y - hand.y) < .001);
});
