// Integration-only check: the PONCO arrival badge (from the arrival candidate)
// and the current-seat HUD rules (from the seat-HUD base) coexist in one ride.
import test from 'node:test';
import assert from 'node:assert/strict';
import {makeState,tick,turnAround} from './travel.js';
import {introRide} from './ponco-intro.js';
import {fieldNavigation,fieldRouteDisplay} from './controls.js';
import {seatLabel,seatWeapon,currentShot} from '../integration/seat-controls.js';

test('same PONCO round trip keeps the workshop arrival badge and current-seat rules',()=>{
  const s=makeState();
  s.crewView='main';
  const notes=[];
  const ride=introRide(s,{turn:()=>turnAround(s),notify:t=>notes.push(t)});
  assert.equal(ride.start(),true);
  for(let i=0;i<60*200&&ride.mode!=='off';i++)
    tick(s,ride.input({}),1/60,()=>{});

  // Arrival candidate: the real unload leaves the one route HUD slot on
  // 工房に帰着／到着 without inventing a destination.
  assert.equal(ride.mode,'off');
  assert.equal(s.stage,'home');
  assert.equal(s.returns,1);
  assert.deepEqual(s.delivered,{'鉄片':2});
  assert.equal(s.destination,null);
  assert.equal(s.homeArrival,true);
  assert.equal(fieldNavigation(s).marker?.id,'workshop');
  const display=fieldRouteDisplay(s);
  assert.equal(display.arrived,true);
  assert.equal(display.goal,'工房に帰着');
  assert.equal(display.meters,'到着');
  assert.equal(display.unit,false);
  assert.match(notes.at(-1),/^PONCO：工房に到着しました。納品 鉄片 ×2$/);

  // Seat-HUD base: the same state still carries the current firing seat and
  // keeps its weapon assignment and safe-zone/seat rules untouched.
  assert.equal(s.crewView,'main');
  assert.equal(seatLabel(s.crewView),'主砲');
  assert.equal(seatWeapon(s.crewView),'main');
  assert.equal(currentShot(s),null,'home safe zone hides a non-defence shot');
  assert.equal(currentShot(s,{atHome:false}),'main');
  assert.equal(currentShot({...s,crewView:'drive'},{atHome:false}),null);
  assert.equal(seatWeapon('drive'),null);
});
