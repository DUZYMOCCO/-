import {test} from 'node:test';
import assert from 'node:assert/strict';
import {seatAim,seatView} from './seat-aim.js';
import {createEncounters,tick} from './encounters.js';
import {combatRide} from '../03_field/ponco-combat.js';
const flat=()=>0;
const from={origin:{x:0,y:4,z:0},pitch:0,yaw:0,manual:false};
const targets=[{id:'behind',x:0,z:15,lift:5},{id:'high',x:0,z:-13,lift:9}];
const eye=()=>1.2;
test('elevated arcade target selected by assist or intentional tilt, never behind',()=>{
 assert.equal(seatAim(from,targets,flat,eye,()=>true)?.id,'high');
 assert.equal(seatAim({...from,manual:true},targets,flat,eye,()=>true),null);
 assert.equal(seatAim({...from,manual:true,pitch:.46},targets,flat,eye,()=>true)?.id,'high');
 assert.equal(seatAim(from,targets,flat,eye,()=>false),null);
});
test('aiming and piloting alone never shoot; dry field shot animates and town blocks shots',()=>{
 const b=createEncounters({spawns:[],safeZones:[{x:0,z:0,r:5}]});
 const p={x:0,z:-12,y:0,heading:0,seatPitch:.6,seatManual:true};
 p.aim=seatView(p,true,flat);
 assert.ok(p.aim.pitch>.2);
 assert.equal(tick(b,1/60,p).events.some(x=>x.type==='main_fx'),false);
 assert.equal(tick(b,1/60,p,{main:true}).events.filter(x=>x.type==='main_fx').length,1);
 assert.equal(tick(b,1/60,p,{main:true}).events.some(x=>x.type==='pulse'),false);
 const dock=createEncounters({spawns:[],safeZones:[{x:0,z:0,r:5}]});
 assert.equal(tick(dock,1/60,{...p,z:0},{main:true}).events.some(x=>x.type==='main_fx'),false);
});
test('PONCO bridges only road travel, stops on block and yields to manual input',()=>{
 const s={x:0,z:-99,heading:0,turnTarget:null,time:0,lastImpact:-10};
 const ride=combatRide(s);
 assert.equal(ride.start(),true);
 assert.ok(ride.input({}).drive>0);
 const user={steer:.5};assert.equal(ride.input(user),user);
 assert.equal(ride.active,false);
 assert.equal(ride.start(),true);
 s.blockageTime=.21;assert.deepEqual(ride.input({}),{brake:true});
 s.x=100;assert.equal(ride.start(),false);
});
