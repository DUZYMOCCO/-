import test from 'node:test';
import assert from 'node:assert/strict';
import {readRubbleRoadWorkshop} from './rubble-travel-workshop.js';
import {validWorkshop,rideProfile} from '../02_workshop/workshop.js';

test('ordinary road arrival carries choices into a valid temporary loadout',()=>{
 const p=readRubbleRoadWorkshop('?rubble-road-arrival=road&rubble-vehicle=1&chassis=skiff&armor=shell&front=ram&engine=compact');
 assert.equal(validWorkshop(p),true);
 const view=rideProfile(p);
 assert.equal(view.chassis,'skiff');
 assert.equal(view.armor,'shell');
 assert.equal(view.front,'ram');
 assert.equal(view.engine,'compact');
});
test('standalone and malformed inputs do not acquire invented equipment',()=>{
 assert.equal(readRubbleRoadWorkshop('?rubble-vehicle=1&chassis=skiff'),null);
 const p=readRubbleRoadWorkshop('?rubble-road-arrival=road&rubble-vehicle=1&chassis=bad&armor=bad&front=bad&engine=bad');
 assert.equal(validWorkshop(p),true);
 assert.equal(rideProfile(p).chassis,'cart');
 assert.equal(rideProfile(p).armor,'bare');
});
