import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fieldRouteHud,fieldNavigation,fieldRouteDisplay,fieldHintVisible,fieldHint} from './controls.js';
import {mapRouteHeading,mapSelectionState} from './map-surface.js';
import {byId,distance} from './world.js';
import {makeState,navigate,actionFor,tick,turnAround} from './travel.js';
import {introRide,introEligible,combatRideRefusal} from './ponco-intro.js';
import {createTripNarrator} from './ponco-trip.js';
import {HEARTH_TOWN_KEY,canRestoreHearthTown,readHearthTown,writeHearthTown} from '../integration/hearth-town-checkpoint.js';

const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');

function memory() {
  const map = new Map(), writes = [];
  return {map, writes, getItem:k=>map.has(k)?map.get(k):null,
    setItem:(k,v)=>{writes.push(k);map.set(k,String(v))}, removeItem:k=>map.delete(k)};
}

test('fresh exploration shows a short no-destination HUD instead of the story overlook', () => {
  const s = makeState();
  assert.equal(s.destination, null);
  assert.deepEqual(fieldNavigation(s), {active:false,explicit:false,marker:null});
  assert.deepEqual(fieldRouteHud(s, byId.overlook, 95), {arrived:false,goal:'目的地なし',meters:'',unit:false});
  const display = fieldRouteDisplay(s);
  assert.equal(display.active, false);
  assert.equal(display.goal, '目的地なし');
  assert.equal(display.meters, '');
  assert.equal(display.unit, false);
  assert.equal(mapRouteHeading(s,null,byId), '行き先：未設定');

  const hint = fieldHint(s, {arrow:0, actionNow:actionFor(s)}).next;
  assert.equal(hint, 'W を長押しで出発。鉄片を2枚拾おう');
  assert.doesNotMatch(hint, /峠|矢印|次の町/);

  const stopped = {...s, x:0, z:-60, atHome:false, departed:true, speed:0, turnTarget:null, heading:0};
  assert.equal(fieldHint(stopped, {arrow:0}).next, '');
  const turning = fieldHint({...s, heading:Math.PI}, {actionNow:actionFor(s)}).next;
  assert.match(turning, /道の方へ/);
  assert.doesNotMatch(turning, /峠|次の町/);

  const html = read('../index.html');
  assert.match(html, /id="field-route"[^>]*class="no-destination"/);
  assert.match(html, /id="field-goal">目的地なし</);
  assert.doesNotMatch(html, /id="field-goal">カザキ/);
  assert.match(html, /id="field-hint"[^>]*hidden/);
});

test('only an explicit map selection shows normal navigation and clearing returns to no-destination', () => {
  const s = makeState();
  assert.equal(navigate(s, 'timber'), true);
  assert.equal(s.destination, 'timber');
  const nav = fieldNavigation(s);
  assert.equal(nav.active, true);
  assert.equal(nav.explicit, true);
  assert.equal(nav.marker.id, 'timber');
  const view = fieldRouteDisplay(s);
  assert.equal(view.active, true);
  assert.equal(view.goal, 'モクへ');
  assert.equal(view.meters, String(Math.round(distance(s, byId.timber))));
  assert.equal(view.unit, true);
  assert.equal(mapRouteHeading(s,null,byId), '案内中：モク');
  assert.equal(fieldHint(s, {arrow:0, actionNow:actionFor(s)}).next, '',
    'the selected name and distance stay in the one route readout');

  s.destination = null;
  assert.equal(fieldNavigation(s).active, false);
  assert.equal(fieldRouteDisplay(s).goal, '目的地なし');
  assert.equal(mapRouteHeading(s,null,byId), '行き先：未設定');

  const controls = read('./controls.js');
  assert.match(controls, /followButton\.onclick=[\s\S]*?s\.destination=null/);
  assert.ok(controls.includes("followButton=q('#field-follow')"));
  assert.ok(controls.includes('fieldNavigation(s,here,auto)'));
  assert.ok(controls.includes('fieldRouteDisplay(s,here,auto)'));
});

test('the map entrance is always labelled 地図 and map panel actions stay intact', () => {
  const html = read('../index.html');
  const controls = read('./controls.js');
  assert.match(html, /id="field-map-toggle"[\s\S]*?<span>地図<\/span>/);
  assert.match(html, /aria-label="地図・時刻・音の設定を開く"/);
  assert.doesNotMatch(controls, /trip-pick/);
  assert.ok(!controls.includes('行き先'));
  assert.ok(!html.includes('地図を開いて行き先を選ぶ'));
  // The map detail panel is another lane and retains its controls and copy.
  for (const id of ['map-title', 'map-text', 'map-supply', 'field-pin', 'field-fast-travel', 'field-follow']) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  assert.match(html, /<h2 id="map-title">/);
});

test('orange stairs next action stays and a competing hint is hidden', () => {
  const s = makeState();
  const action = actionFor(s);
  assert.equal(action.type, 'workshop');
  assert.equal(action.label, '廃屋の階段を下りる');
  assert.equal(fieldHintVisible('廃屋の階段を下りる → 製作 → 装備する', action), false);
  assert.equal(fieldHintVisible('廃屋の階段を下りるか、出発して鉄片を集めよう', action), false);
  assert.equal(fieldHintVisible('W を長押しで出発。鉄片を2枚拾おう', action), true);
  assert.equal(fieldHintVisible('', action), false);
  assert.equal(fieldHintVisible(null, action), false);

  const controls = read('./controls.js');
  const html = read('../index.html');
  const travel = read('./travel.js');
  assert.ok(controls.includes('action.hidden=!actionNow'));
  assert.ok(controls.includes('fieldHintVisible(next,actionNow)'));
  assert.match(html, /id="field-action"/);
  assert.ok(travel.includes("廃屋の階段を下りる"));
});

test('fresh save and existing town checkpoint data keep their original rules', () => {
  const s = makeState();
  assert.equal(s.destination, null);
  assert.equal(s.returns, 0);
  assert.equal(s.cargo, 0);
  assert.deepEqual(s.delivered, {});
  const fresh = {atHome:true,destination:null,cargo:0,cargoGoods:{scrap:0},digCargo:{},rescuePassenger:0,evacuationMode:null};
  assert.equal(canRestoreHearthTown(fresh), true);
  assert.equal(canRestoreHearthTown({...fresh, destination:'home'}), false);

  const storage = memory();
  const parked = {dock:'lake', x:0, z:132.26, a:Math.PI};
  assert.equal(writeHearthTown(storage, {place:'lake', atGate:true, parked}), true);
  assert.deepEqual(storage.writes, [HEARTH_TOWN_KEY]);
  assert.deepEqual(readHearthTown(storage), {place:'lake', atGate:true, benchBack:'hall', parked});
});

test('PONCO round trip, destination notices, cancellation and intro flags keep working', () => {
  const s = makeState(), notes = [], trail = [];
  assert.equal(introEligible({revision:0, returns:0}, s), true);
  assert.equal(introEligible({revision:1, returns:0}, s), false);
  assert.equal(fieldNavigation(s).active, false);
  assert.match(combatRideRefusal({destination:'timber'}), /地図で指定した目的地/);

  const ride = introRide(s, {turn:()=>turnAround(s), notify:t=>notes.push(t)});
  const voice = createTripNarrator(s, {say:t=>trail.push(t)});
  assert.equal(ride.start(), true);
  voice.begin();
  let initialActive = null;
  for (let i = 0; i < 60 * 200 && ride.mode !== 'off'; i++) {
    tick(s, ride.input({}), 1 / 60, e => voice.observe(e), () => {});
    if (i === 0) initialActive = fieldNavigation(s).active;
    voice.update();
  }
  assert.equal(initialActive, false, 'the HUD does not promote the internal route during initial free exploration');
  assert.equal(ride.mode, 'off');
  assert.equal(s.stage, 'home');
  assert.equal(s.returns, 1);
  assert.deepEqual(s.delivered, {'鉄片':2});
  assert.equal(s.destination, null);
  assert.ok(trail.includes('目的地：サビバ'), 'PONCO destination notice is preserved');
  assert.ok(notes.some(t => /工房に到着/.test(t)));
  assert.equal(s.destination, null, 'the HUD never auto-sets a destination or route');
  assert.equal(fieldNavigation(s).active, true);
  assert.equal(fieldNavigation(s).marker.id, 'workshop');
  const endDisplay = fieldRouteDisplay(s);
  assert.equal(endDisplay.active, true);
  assert.equal(endDisplay.arrived, true);
  assert.equal(endDisplay.goal, '工房に帰着');
  assert.equal(endDisplay.meters, '到着');
  assert.equal(endDisplay.unit, false);

  const s2 = makeState();
  const ride2 = introRide(s2, {turn:()=>turnAround(s2), notify:()=>{}});
  assert.equal(ride2.start(), true);
  const manual = {drive:1, steer:.2, brake:false};
  assert.deepEqual(ride2.input(manual), manual, 'manual input cancels auto-drive and is not swallowed');
  assert.equal(ride2.mode, 'off');

  const field = read('./field.js');
  const controls = read('./controls.js');
  assert.ok(field.includes('toggleTownSeat()'));
  assert.ok(field.includes('state.townSeat=false'));
  assert.ok(field.includes('setDestination(id){return navigate(state,id)}'));
  assert.ok(controls.includes('function release(){releasePointers();keys.clear();}'));
});

test('the selected stockyard uses the proper name in route text as well as the pin',()=>{
  assert.equal(mapRouteHeading({destination:'salvage'},null,byId),'案内中：サビバ');
  assert.match(mapSelectionState({destination:'salvage',x:0,z:0},'salvage',byId).title,/^サビバ/);
});
