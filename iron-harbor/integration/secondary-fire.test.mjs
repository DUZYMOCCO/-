// The secondary seat fires whenever it is pressed off cooldown, with or
// without a usable target. Every shot has a small silent visual; only a
// usable target receives the existing stun. The no-target notice is gone.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createEncounters, tick, returnCargo} from '../04_encounters/encounters.js';

const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const HOME = {x: 0, z: 0, r: 18};
const player = (crewView = 'secondary', extra = {}) => ({
  x: 0, z: -45, y: 0, heading: 0, speed: 0, townSeat: false, tier: 0,
  crewView, aim: null, ...extra,
});
const types = (events, type) => events.filter(e => e.type === type);
const notice = events => types(events, 'secondary_no_target');

test('secondary press with no target fires, shows a silent shot and starts cooldown', () => {
  const b = createEncounters({spawns: [], safeZones: [HOME]});
  const p = player();

  const first = tick(b, 1 / 60, p, {secondary: true});
  assert.equal(types(first.events, 'secondary_fx').length, 1, 'one press gives one visible shot');
  assert.equal(types(first.events, 'dazed').length, 0, 'no stun without a target');
  assert.equal(types(first.events, 'main_fx').length, 0, 'secondary never borrows main');
  assert.equal(notice(first.events).length, 0, 'the old no-target notice is gone');
  assert.equal(first.secondaryCD, 2.3, 'the existing secondary cooldown starts');

  for (let i = 0; i < 12; i++) {
    const held = tick(b, 1 / 60, p, {secondary: true});
    assert.equal(types(held.events, 'secondary_fx').length, 0, 'cooldown blocks a held repeat');
    assert.equal(notice(held.events).length, 0);
  }

  tick(b, 1 / 60, p, {});
  const again = tick(b, 1 / 60, p, {secondary: true});
  assert.equal(types(again.events, 'secondary_fx').length, 0, 'a new press during cooldown stays quiet');
  assert.equal(again.events.length, 0);

  for (let i = 0; i < 200 && b.secondaryCD > 0; i++) tick(b, 1 / 60, p, {});
  const ready = tick(b, 1 / 60, p, {secondary: true});
  assert.equal(types(ready.events, 'secondary_fx').length, 1, 'fires again once the cooldown ends');
});

test('every shot carries the current seat aim, never the old notice', () => {
  const b = createEncounters({spawns: [], safeZones: [HOME]});
  const aim = {origin: {x: 0, y: 4.3, z: -45}, yaw: 0.2, pitch: 0.1, manual: true};
  const view = tick(b, 1 / 60, player('secondary', {aim}), {secondary: true});
  const fx = types(view.events, 'secondary_fx');
  assert.equal(fx.length, 1);
  assert.deepEqual(fx[0].aim, aim);
  assert.equal(notice(view.events).length, 0);
});

test('a usable target keeps the existing stun; holding fires at the existing interval', () => {
  const b = createEncounters({
    spawns: [{id: 'target', kind: 'rustling', x: 0, z: -52}], safeZones: [HOME],
  });
  const p = player();
  let shots = 0, dazed = 0, firstAt = 0, secondAt = 0;
  for (let f = 1; f <= 280; f++) {
    const view = tick(b, 1 / 60, p, {secondary: true});
    if (types(view.events, 'secondary_fx').length) {
      shots++;
      if (shots === 1) firstAt = f;
      if (shots === 2) secondAt = f;
    }
    for (const e of types(view.events, 'dazed')) {
      assert.equal(e.id, 'target');
      assert.equal(e.duration, 1.25, 'stun duration is unchanged');
      dazed++;
    }
    assert.equal(notice(view.events).length, 0);
    assert.equal(types(view.events, 'main_fx').length, 0);
  }
  assert.equal(shots, 3, 'first shot plus one per 2.3s reload while held');
  assert.equal(dazed, 3, 'each usable hit still stuns');
  assert.equal(secondAt - firstAt, 138, '2.3s interval at 60Hz');
});

test('unusable enemies still get a visual shot but no stun and no notice', () => {
  const cases = [
    ['out of range', {spawns: [{id: 'far', kind: 'rustling', x: 0, z: -90}]}, {}],
    ['large without permission', {spawns: [{id: 'big', kind: 'cloudray', x: 0, z: -52}]}, {}],
    ['disguised mimic outside notice', {spawns: [{id: 'mimic', kind: 'sleeper', x: 0, z: -62}]}, {}],
    ['hidden by line of sight', {spawns: [{id: 'hidden', kind: 'rustling', x: 0, z: -52}]},
      {hooks: {canSee: () => false}}],
    ['disabled enemy with no HP', {spawns: [{id: 'gone', kind: 'rustling', x: 0, z: -52}], zero: true}, {}],
    ['already-dazed enemy', {spawns: [{id: 'dazed', kind: 'rustling', x: 0, z: -52}], stun: 1}, {}],
  ];
  for (const [label, world, extra] of cases) {
    const b = createEncounters({safeZones: [HOME], ...world});
    if (world.zero) b.enemies[0].hp = 0;
    if (world.stun) b.enemies[0].stun = world.stun;
    const view = tick(b, 1 / 60, player(), {secondary: true}, extra.hooks);
    assert.equal(types(view.events, 'dazed').length, 0, `${label}: no stun`);
    assert.equal(types(view.events, 'secondary_fx').length, 1, `${label}: one visible shot`);
    assert.equal(notice(view.events).length, 0, `${label}: no old notice`);
    assert.equal(view.secondaryCD > 2 && view.secondaryCD <= 2.3, true, `${label}: cooldown starts`);
  }
});

test('cooldown honours the existing crew reload and stays silent while active', () => {
  const b = createEncounters({spawns: [], safeZones: [HOME], loadout: {crewSecondary: {reload: 1.1}}});
  const p = player();
  const first = tick(b, 1 / 60, p, {secondary: true});
  assert.equal(types(first.events, 'secondary_fx').length, 1);
  assert.ok(Math.abs(first.secondaryCD - 2.3 * 1.1) < 1e-9, 'reload modifier is unchanged');

  let shots = 0;
  for (let f = 0; f < 160; f++) {
    const v = tick(b, 1 / 60, p, {secondary: true});
    shots += types(v.events, 'secondary_fx').length;
    assert.equal(notice(v.events).length, 0);
  }
  // One more shot at 2.53s (~152 frames) after the first.
  assert.equal(shots, 1, 'scaled cooldown delays the held shot');
});

test('other seats and seat switches never fire the secondary shot', () => {
  for (const crewView of ['drive', 'main', 'turret']) {
    const b = createEncounters({spawns: [], safeZones: [HOME]});
    const view = tick(b, 1 / 60, player(crewView), {secondary: true});
    assert.equal(types(view.events, 'secondary_fx').length, 0, `${crewView} cannot fire secondary`);
    assert.equal(types(view.events, 'dazed').length, 0);
    assert.equal(view.secondaryCD, 0, `${crewView} does not start secondary cooldown`);
  }

  // Held secondary input during a main-seat tick is ignored; the shared
  // cooldown also follows the vehicle across a seat switch and back.
  const b = createEncounters({spawns: [], safeZones: [HOME]});
  const p = player();
  const first = tick(b, 1 / 60, p, {secondary: true});
  assert.equal(types(first.events, 'secondary_fx').length, 1);
  p.crewView = 'main';
  for (let i = 0; i < 20; i++) {
    const mainSeat = tick(b, 1 / 60, p, {secondary: true});
    assert.equal(types(mainSeat.events, 'secondary_fx').length, 0, 'main seat ignores held secondary');
    assert.equal(types(mainSeat.events, 'main_fx').length, 0, 'main seat did not get a main press');
  }
  p.crewView = 'secondary';
  const back = tick(b, 1 / 60, p, {secondary: true});
  assert.equal(types(back.events, 'secondary_fx').length, 0, 'switch back during cooldown stays quiet');
  assert.equal(types(back.events, 'dazed').length, 0);
});

test('safe-zone block and existing return still reset the secondary cooldown', () => {
  const b = createEncounters({spawns: [], safeZones: [HOME]});
  const parked = player('secondary', {x: 0, z: 0});
  const home = tick(b, 1 / 60, parked, {secondary: true});
  assert.equal(home.atHome, true);
  assert.equal(types(home.events, 'secondary_fx').length, 0, 'the safe zone still blocks a shot');
  assert.equal(home.secondaryCD, 0);

  // Fire outside, then dock with cargo: the existing return clears both
  // cooldowns, repairs HP and hands the cargo back.
  const p = player();
  tick(b, 1 / 60, p, {secondary: true});
  assert.ok(b.secondaryCD > 0);
  b.mainCD = 0.9;
  b.cargo.scrap = 2;
  b.hp = 40;
  const returned = returnCargo(b, {...p, x: 0, z: 0});
  assert.deepEqual(returned, {scrap: 2, shell: 0, coil: 0});
  assert.equal(b.secondaryCD, 0, 'return clears secondary cooldown');
  assert.equal(b.mainCD, 0);
  assert.equal(b.hp, b.maxHp);
  const after = tick(b, 1 / 60, player(), {secondary: true});
  assert.equal(types(after.events, 'secondary_fx').length, 1, 'secondary works again after leaving');
});

test('disabled player never fires or starts the secondary cooldown', () => {
  const b = createEncounters({spawns: [], safeZones: [HOME]});
  b.hp = 0;
  const view = tick(b, 1 / 60, player(), {secondary: true});
  assert.equal(view.disabled, true, 'outside the vehicle is still blocked');
  assert.equal(types(view.events, 'secondary_fx').length, 0);
  assert.equal(view.secondaryCD, 0);
});

test('HUD renders each secondary shot silently and the old notice is removed', () => {
  const adv = read('./adventure.js');
  const encounters = read('../04_encounters/encounters.js');
  const ink = read('./cannon-ink.js');

  assert.equal((adv.match(/secondary_no_target/g) ?? []).length, 0, 'HUD no longer relays a no-target event');
  assert.equal(adv.includes('足止めできる敵がいない'), false, 'the no-target toast text is gone');
  assert.equal(encounters.includes('secondary_no_target'), false, 'encounter emits no no-target event');
  assert.equal(encounters.includes('i.pressed?.secondary'), false, 'no press-edge notice branch remains');

  const handler = adv.slice(adv.indexOf("if(e.type==='secondary_fx'){"), adv.indexOf("if(e.type==='main_fx'){"));
  assert.ok(handler.includes('ink.puff('), 'the secondary shot uses the small ink puff');
  assert.equal(/salvageSound|sound/i.test(handler), false, 'the secondary shot is silent');
  assert.ok(handler.includes("e.aim??"), 'it reuses the seat aim origin');
  assert.ok(handler.includes('host.toast') === false, 'no toast per shot');

  assert.ok(ink.includes('if(jobs.length>=16)jobs.shift()'), 'existing finite pool caps secondary puffs');
  assert.ok(ink.includes("add({kind:'puff',at:{x:at.x,y:at.y,z:at.z},life:.34})"), 'puff has a short fixed life');
  assert.ok(ink.includes('if(jobs[i].age>jobs[i].life)jobs.splice(i,1)'), 'finished puffs are removed');
  assert.ok(ink.includes("j.kind==='puff'?puff(j,base)"), 'the puff reuses the shared fire/smoke tiles');
  assert.ok(ink.includes('Number.isFinite(at.x)'), 'bad points are ignored');
  assert.ok(adv.includes("if(e.type==='secondary_fx')"), 'HUD handles the shot event');
});
