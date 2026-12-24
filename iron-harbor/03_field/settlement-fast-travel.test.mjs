import test from 'node:test';
import assert from 'node:assert/strict';
import {byId,settlementAt,settlementRange} from './world.js';
import {makeState} from './travel.js';
import {fastTravelStatus} from './fast-travel.js';
import {fieldLocationContext} from './controls.js';

const known={timber:1,tide:1,steam:1};

test('HUD location and fast-travel origin share the settlement boundary',()=>{
  const s=makeState();
  s.survey={...known};
  s.x=0;s.z=-24;
  assert.equal(settlementAt(s)?.id,'home');
  assert.equal(fieldLocationContext(s)?.id,'home');
  assert.equal(fastTravelStatus(s,'tide'),null);
  assert.equal(fastTravelStatus(s,'home'),'same');
  // Exactly on the 31 m boundary is outside, matching the strict < label check.
  s.z=-settlementRange;
  assert.equal(settlementAt(s),null);
  assert.equal(fastTravelStatus(s,'tide'),'origin');
  s.z=-(settlementRange-.01);
  assert.equal(settlementAt(s)?.id,'home');
  assert.equal(fieldLocationContext(s)?.id,'home');
  assert.equal(fastTravelStatus(s,'tide'),null);
});

test('other named field sites keep their 21 m label range and are not origins',()=>{
  const s=makeState();
  s.survey={...known};
  s.x=byId.salvage.x;s.z=byId.salvage.z;
  assert.equal(settlementAt(s),null);
  assert.equal(fieldLocationContext(s)?.id,'salvage');
  assert.equal(fastTravelStatus(s,'tide'),'origin');
  s.x=byId.salvage.x+20;
  assert.equal(fieldLocationContext(s)?.id,'salvage');
  s.x=byId.salvage.x+21;
  assert.equal(fieldLocationContext(s),null);
});

test('unvisited towns are not origin-blocked while destination unlock is preserved',()=>{
  const s=makeState();
  s.x=byId.tide.x-24;s.z=byId.tide.z;
  assert.equal(settlementAt(s)?.id,'tide');
  assert.equal(fieldLocationContext(s)?.id,'tide');
  assert.equal(fastTravelStatus(s,'home'),null,'physically inside シオ can leave');
  assert.equal(fastTravelStatus(s,'tide'),'unvisited','シオ is still locked as a destination');
  assert.equal(fastTravelStatus(s,'timber'),'unvisited');
});

test('fast-travel restrictions still apply inside the wider origin boundary',()=>{
  const s=makeState();
  s.survey={...known};
  s.x=byId.timber.x-24;s.z=byId.timber.z;
  assert.equal(settlementAt(s)?.id,'timber');
  s.speed=1;
  assert.equal(fastTravelStatus(s,'tide'),'moving');
  s.speed=0;s.disabled=true;
  assert.equal(fastTravelStatus(s,'tide'),'disabled');
  s.disabled=false;s.driveProfile={overload:1};
  assert.equal(fastTravelStatus(s,'tide'),'overload');
  s.driveProfile=null;s.cargoGoods={'防水樹脂':1};
  assert.equal(fastTravelStatus(s,'tide'),'townCargo');
  s.cargoGoods={};
  assert.equal(fastTravelStatus(s,'tide',{deliveryMission:true}),'mission');
  assert.equal(fastTravelStatus(s,'tide',{rescuePassenger:true}),'rescue');
});
