import test from 'node:test';
import assert from 'node:assert/strict';
import {mainShotNote,currentShot,seatWeapon} from './seat-controls.js';

test('main cannon note explains why a town shot is blocked',()=>{
  const note=mainShotNote({atHome:true,townSeat:false});
  assert.match(note,/町の中では発射できない/);
  assert.match(note,/出発したら主砲を試そう/);
});

test('main cannon note stays silent when the shot is available',()=>{
  assert.equal(mainShotNote({atHome:false,townSeat:false}),null);
  assert.equal(mainShotNote({atHome:true,townSeat:true}),null,'town defence post may fire');
  assert.equal(mainShotNote({atHome:false,townSeat:true}),null);
  assert.equal(mainShotNote(),null);
});

test('seat to weapon assignment matches existing code/data; special stays unassigned',()=>{
  assert.equal(seatWeapon('main'),'main');
  assert.equal(seatWeapon('secondary'),'secondary');
  assert.equal(seatWeapon('turret'),'main','turret keeps its existing main-cannon assignment (town defence seat)');
  assert.equal(seatWeapon('drive'),null);
  assert.equal(seatWeapon('special'),null);
});

test('one current-seat shot availability covers driving/home/town defence/tier/foot/map',()=>{
  const base={crewView:'main',tier:0,disabled:false,townSeat:false,evacuationMode:'vehicle'};
  assert.equal(currentShot({...base,crewView:'drive'},{atHome:false}),null);
  assert.equal(currentShot({...base},{atHome:false}),'main');
  assert.equal(currentShot({...base,crewView:'secondary'},{atHome:false}),'secondary');
  assert.equal(currentShot({...base,crewView:'turret'},{atHome:false}),'main');
  assert.equal(currentShot({...base},{atHome:true}),null,'town safe zone hides non-defence shot');
  assert.equal(currentShot({...base,townSeat:true,crewView:'turret'},{atHome:true}),'main','fixed defence seat still fires');
  assert.equal(currentShot({...base,townSeat:true,crewView:'turret'},{atHome:true,blocked:true}),null,'map/pause blocks it');
  assert.equal(currentShot({...base},{atHome:false,blocked:true}),null);
  assert.equal(currentShot({...base,tier:1},{atHome:false}),null);
  assert.equal(currentShot({...base,disabled:true},{atHome:false}),null);
  for(const evacuationMode of ['foot','down'])
    assert.equal(currentShot({...base,evacuationMode},{atHome:false}),null);
  assert.equal(currentShot({...base,atHome:false,crewView:'drive'},{atHome:false}),null);
});
