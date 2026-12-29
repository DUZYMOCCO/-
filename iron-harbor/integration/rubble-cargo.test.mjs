import test from 'node:test';
import assert from 'node:assert/strict';
import * as cargo from './road-cargo-checkpoint.js';
import * as garage from '../02_workshop/workshop.js';
import {rubbleSalvageDrop} from '../docs/regions-20261226/rubble/private-rubble-r180/rubble-road-arrival.js';
import {createEncounters,claimLoot} from '../docs/regions-20261226/rubble/04_encounters/encounters.js';

const gate={x:419,z:-302,heading:2.67};
const drop=rubbleSalvageDrop();
test('old saves can discover the cache; reload and atomic workshop return grant it once',()=>{
  const old=garage.decodeWorkshop(garage.encodeWorkshop(garage.createWorkshop(7)));
  assert.equal(cargo.rubbleSalvageAvailable(old),true);
  const carrying=cargo.rememberEncounterCargo(old,drop,gate);
  assert.equal(carrying.inventory.scrap,0);
  const reload=garage.decodeWorkshop(garage.encodeWorkshop(carrying));
  const battle=createEncounters();
  cargo.restoreEncounterCargo(reload,{},battle);
  assert.equal(battle.cargo.scrap,2);
  assert.equal(cargo.rubbleSalvageAvailable(reload),false);
  assert.equal(cargo.rememberEncounterCargo(reload,drop,gate),null);
  const credited=cargo.depositEncounterCargo(garage.receiveLoot(reload,{id:'roka:rubble-test',materials:battle.cargo}));
  const landed=garage.decodeWorkshop(garage.encodeWorkshop(credited));
  assert.equal(landed.inventory.scrap,2);
  assert.equal(landed.returns,1);
  assert.equal(cargo.hasEncounterCargo(landed),false);
  assert.equal(cargo.rubbleSalvageAvailable(landed),false);
  assert.equal(cargo.rememberEncounterCargo(landed,drop,gate),null);
});
test('stand-off and failed saves cannot take the drop; only the existing pickup path can',()=>{
  const battle=createEncounters();
  battle.drops.push(drop);
  let calls=0;
  const here={x:drop.x,z:drop.z,speed:0};
  assert.equal(claimLoot(battle,{...here,x:here.x-20},{rememberLoot:()=>{calls++;return true;}}),null);
  assert.equal(calls,0);
  assert.equal(claimLoot(battle,here,{rememberLoot:()=>false}),null);
  assert.equal(battle.drops.length,1);
  assert.equal(battle.cargo.scrap,0);
  assert.deepEqual(claimLoot(battle,here,{rememberLoot:()=>true}),{scrap:2});
  assert.equal(battle.drops.length,0);
});
test('invalid position or altered quantities are not saved',()=>{
  const profile=garage.createWorkshop();
  assert.equal(cargo.rememberEncounterCargo(profile,drop,{...gate,x:Infinity}),null);
  assert.equal(cargo.rememberEncounterCargo(profile,{...drop,materials:{scrap:3}},gate),null);
});
