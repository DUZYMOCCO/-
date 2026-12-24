// Replaces the old forward-ring requirement: the driving view used to fire the
// main-cannon forward ring with F / the main button. The seat-HUD prototype
// makes driving a no-fire seat: only the current firing seat's one button / F
// can fire, and only that seat's weapon action reaches the encounter rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createEncounters, tick} from '../04_encounters/encounters.js';
import {seatView, seatWeapon} from '../04_encounters/seat-aim.js';
import {mainShotNote, currentShot} from './seat-controls.js';

const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const flat = () => 0;
const HOME = {x: 0, z: 0, r: 18};
const seatPlayer = (crewView, z = -45, extra = {}) => ({
  x: 0, z, y: 0, heading: 0, speed: 0, townSeat: false, tier: 0,
  crewView, aim: null, ...extra,
});
const mainFires = events => events.filter(e => e.type === 'main_fx');

test('driving view never fires, even with a target in the old forward ring and every weapon action held', () => {
  const b = createEncounters({
    spawns: [{id: 'target', kind: 'rustling', x: 0, z: -52}],
    safeZones: [HOME],
  });
  const p = seatPlayer('drive', -45);
  assert.equal(p.aim, null);
  const view = tick(b, 1 / 60, p, {main: true, secondary: true, special: true});
  assert.equal(mainFires(view.events).length, 0, 'driving emits no main_fx');
  assert.equal(view.events.some(e => e.type === 'dazed' || e.type === 'special'), false,
    'driving cannot borrow secondary or special either');
  assert.equal(view.events.some(e => e.type === 'pulse'), false);
  assert.equal(seatWeapon('drive'), null);
  assert.equal(currentShot({...p, atHome: false}), null, 'the HUD has no driving shot action');
});

test('main and turret seats fire main; secondary fires only secondary; wrong-seat actions are ignored', () => {
  for (const crewView of ['main', 'turret']) {
    const b = createEncounters({spawns: [{id: 'target', kind: 'rustling', x: 0, z: -52}], safeZones: [HOME]});
    const view = tick(b, 1 / 60, seatPlayer(crewView), {main: true});
    assert.equal(mainFires(view.events).length, 1, `${crewView} seat uses main`);
    assert.equal(seatWeapon(crewView), 'main');
  }
  const secondary = createEncounters({
    spawns: [{id: 'target', kind: 'rustling', x: 0, z: -52}], safeZones: [HOME],
  });
  const p = seatPlayer('secondary');
  const wrong = tick(secondary, 1 / 60, p, {main: true, special: true});
  assert.equal(mainFires(wrong.events).length, 0, 'secondary seat cannot fire main');
  assert.equal(wrong.events.some(e => e.type === 'dazed' || e.type === 'special'), false);
  const right = tick(secondary, 1 / 60, p, {secondary: true});
  assert.equal(mainFires(right.events).length, 0);
  assert.equal(right.events.some(e => e.type === 'dazed'), true, 'secondary seat uses its own action');
  assert.equal(seatWeapon('secondary'), 'secondary');
});

test('special logic is preserved at the low level but has no current seat/equipment mapping', () => {
  assert.equal(seatWeapon('special'), null, 'special stays unassigned rather than invented');
  for (const crewView of ['drive', 'main', 'secondary', 'turret']) {
    const b = createEncounters({spawns: [{id: 'target', kind: 'rustling', x: 0, z: -48}], safeZones: [HOME]});
    const view = tick(b, 1 / 60, seatPlayer(crewView), {special: true});
    assert.equal(view.events.some(e => e.type === 'special'), false,
      `${crewView} seat has no special shot in this prototype`);
  }
  // Callers without seat state keep the existing encounter logic for legacy tests.
  const legacy = createEncounters({spawns: [{id: 'target', kind: 'rustling', x: 0, z: -48}], safeZones: [HOME]});
  const p = seatPlayer('drive');
  delete p.crewView;
  const view = tick(legacy, 1 / 60, p, {special: true});
  assert.equal(view.events.some(e => e.type === 'special'), true);
  assert.equal(view.charge, 0);
  const adv = read('./adventure.js');
  const encounters = read('../04_encounters/encounters.js');
  assert.ok(encounters.includes('if(i.special&&s.charge>0)'), 'existing special battle logic stays');
  assert.ok(encounters.includes("emit(s,'special',{count:nearby.length});"));
  assert.ok(adv.includes("['main','secondary','special','interact']"));
});

test('the town safe zone still blocks a non-defence-main shot and keeps the one-line note', () => {
  const b = createEncounters({spawns: [{id: 'target', kind: 'rustling', x: 0, z: -19}], safeZones: [HOME]});
  const p = seatPlayer('main', -12, {aim: null});
  const view = tick(b, 1 / 60, p, {main: true});
  assert.equal(view.atHome, true);
  assert.equal(mainFires(view.events).length, 0);
  const note = mainShotNote({atHome: view.atHome, townSeat: false});
  assert.match(note, /町の中では発射できない/);
  assert.equal(note.includes('\n'), false);
  assert.equal(currentShot({...p, atHome: true}), null, 'the HUD hides the unavailable home shot');
});

test('fixed town defence seat keeps firing its existing main shot from home', () => {
  const b = createEncounters({spawns: [], safeZones: [HOME]});
  const p = {
    x: 4.6, z: -4.5, y: 0, heading: 0, speed: 0, townSeat: true, tier: 0,
    crewView: 'turret', seatYaw: 0, seatPitch: 0, seatManual: false,
  };
  p.aim = seatView(p, true, flat);
  const view = tick(b, 1 / 60, p, {main: true, secondary: true, special: true});
  assert.equal(view.atHome, true);
  assert.equal(mainFires(view.events).length, 1, 'defence seat still emits its main_fx');
  assert.equal(view.events.some(e => e.type === 'dazed' || e.type === 'special'), false,
    'defence seat only gets the existing main action');
  assert.equal(currentShot({...p, atHome: true}), 'main');
  assert.equal(currentShot({...p, atHome: true}, {blocked: true}), null);
});

test('HUD exposes one fire button and explicit seat switch; no hidden per-seat keys remain', () => {
  const adv = read('./adventure.js');
  const css = read('./adventure.css') + read('../harbor.css');
  assert.ok(adv.includes('data-seat-name'), 'current seat label');
  assert.ok(adv.includes('data-crew-view aria-label="席を替える">席を替える</button>'));
  assert.ok(adv.includes('data-fire aria-label="撃つ" hidden>撃つ</button>'));
  assert.equal((adv.match(/data-fire/g) ?? []).length >= 1, true);
  assert.ok(!adv.includes('data-power'), 'old three per-seat power buttons are removed');
  assert.ok(!adv.includes('Digit2') && !adv.includes('Digit3'), '2/3 cannot bypass the current seat');
  assert.ok(adv.includes("const keyMap={KeyF:'fire',KeyG:'interact'};"));
  assert.ok(adv.includes('if(fireButton.hidden!==!action)fireButton.hidden=!action;'));
  assert.ok(adv.includes("const action=readShot();"), 'F, pointerdown and accessible click share readShot');
  assert.ok(css.includes('.adventure-seat-name{') && css.includes('[data-fire]'));
  assert.ok(!css.includes('[data-power'), 'CSS no longer styles per-seat power buttons');
  assert.ok(css.includes('.at-town-post .adventure-buttons [data-fire]'));
});

test('held shot input is released on seat change, driving/PONCO/map/leave transitions', () => {
  const adv = read('./adventure.js');
  const click = adv.slice(adv.indexOf("cameraButton.addEventListener('click'"), adv.indexOf('const cameraTouches'));
  assert.ok(click.includes('hold.reset();'), 'seat change releases held fire');
  assert.ok(adv.includes('function releaseShotIfStale(auto=!!host.autoDriving){'));
  assert.ok(adv.includes('const changed=lastShotSeat!==state.crewView||lastAutoDriving!==auto;'));
  assert.ok(adv.includes('const borrowed=fireHeld()&&(!action||!hold.peek(action));'));
  assert.ok(adv.includes('if(changed||borrowed)hold.reset();'));
  const step = adv.slice(adv.indexOf("host.on('step'"), adv.indexOf("host.on('render'"));
  assert.ok(step.indexOf('releaseShotIfStale();') >= 0 && step.indexOf('releaseShotIfStale();') < step.indexOf('const input=hold.sample();'),
    'step releases stale/held input before sampling');
  const render = adv.slice(adv.indexOf("host.on('render'"));
  assert.ok(render.includes('releaseShotIfStale();\n    showView();') ||
    render.includes('releaseShotIfStale();\r\n    showView();'), 'render releases while paused/map/bench');
  const shot = adv.slice(adv.indexOf('const shotNow='), adv.indexOf('let lastShotSeat='));
  assert.ok(shot.includes('blocked:!!bench||host.paused||salvagePanel.isOpen()'),
    'map pause, workshop and salvage panel block the shot');
  assert.ok(adv.includes("document.querySelector('#field-map-toggle')?.addEventListener('click',hold.reset);"));
  assert.ok(adv.includes("const releasePoncoInput=e=>{if(e.target?.closest?.('#ponco-intro-drive,[data-ponco-combat]'))hold.reset();};"));
  assert.ok(adv.includes("for(const kind of ['pointerdown','click'])document.addEventListener(kind,releasePoncoInput,true);"));
  assert.ok(adv.includes('window.addEventListener(\'blur\',hold.reset);'));
  assert.ok(adv.includes("window.addEventListener('orientationchange',hold.reset);"));
  assert.ok(adv.includes("window.addEventListener('pagehide',hold.reset);"));
  assert.ok(adv.includes("document.addEventListener('visibilitychange',hold.reset);"));
});
