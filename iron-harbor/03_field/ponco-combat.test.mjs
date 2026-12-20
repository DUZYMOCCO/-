import assert from 'node:assert/strict';
import test from 'node:test';
import {combatRide} from './ponco-combat.js';
import {introRide} from './ponco-intro.js';
import {roadDistance,obstacles,block,isBlocked,heightAt} from './world.js';
import * as travel from './travel.js';

const north=(s={})=>({x:0,z:-45,time:0,heading:0,turnTarget:null,speed:0,blockageTime:0,lastImpact:-10,...s});

test('a manual touch cancels automatic input immediately, without swallowing it',()=>{
 for(const raw of [{drive:-.7},{steer:.6},{brake:true}]){
  const s=north({evacuationMode:'vehicle'}),ride=combatRide(s);
  assert.equal(ride.start(),true);
  assert.ok(ride.input({}).drive>0);
  assert.equal(ride.input(raw),raw);
  assert.equal(ride.active,false);
 }
});

test('co-driver starts only when on a suitable road, facing travel, and mounted',()=>{
 for(const s of [north({x:11}),north({heading:Math.PI/2}),north({tier:1}),north({evacuationMode:'foot'})]){
  assert.equal(combatRide(s).start(),false);
 }
});

test('unavoidable wall causes early braking then releases control; a cleared road resumes',()=>{
 const s=north(), wall={x:0,z:-54,r:5,h:3};
 const bs=[wall];
 const r=combatRide(s,{blockers:bs});
 assert.equal(r.start(),true);
 assert.deepEqual(r.input({}),{brake:true});
 s.time=.6;bs.pop();
 assert.ok(r.input({}).drive>0);
 bs.push(wall);s.time=1;
 assert.deepEqual(r.input({}),{brake:true});
 s.time=2;
 assert.deepEqual(r.input({}),{brake:true});
 assert.equal(r.active,false);
});

test('solid road hazard gets a detour; low rubble and crushable rails do not',()=>{
 const s=north(),o={x:0,z:-53,r:.55,h:2};
 const r=combatRide(s,{blockers:[o]});
 assert.equal(r.start(),true);
 assert.ok(Math.abs(r.input({}).steer)>.15);
 for(const b of [{...o,h:.15,tag:'rock',r:.3},{...o,railRun:true},{...o,propId:'test'}]){
  const c=combatRide(s,{blockers:[b]});c.start();
  assert.ok(Math.abs(c.input({}).steer)<.01);
 }
});

test('lookahead turns and slows before a corner, rather than cutting at cruise power',()=>{
 const s=north({z:-49,speed:7});
 const c=combatRide(s,{network:[[[0,-20],[0,-55],[20,-78]]],blockers:[],roadGap:()=>0});
 c.start();
 const up=c.input({});
 assert.ok(up.steer>.18);
 const straight=combatRide(s,{blockers:[],roadGap:()=>0});
 straight.start();
 assert.ok(up.drive<straight.input({}).drive);
});

for(const hz of [30,60,120])test('real movement safely clears a roadside detour at '+hz+' Hz',()=>{
 const x=0,z=-48.5;
 const hazard=block(x,z,.40,2,'ponco-test');
 try{
  const s=Object.assign(travel.makeState(),north({z:-35,evacuationMode:'vehicle'}),{y:heightAt(0,-35)});
  const r=combatRide(s);assert.equal(r.start(),true);
  let peak=0,nearPass=0,impacts=0;
  for(let i=0;i<hz*7;i++){
   travel.tick(s,r.input({}),1/hz,e=>{if(e.type==='impact')impacts++});
   peak=Math.max(peak,roadDistance(s.x,s.z));
   if(Math.abs(s.z-z)<2)nearPass=Math.max(nearPass,Math.abs(s.x));
   assert.equal(isBlocked(s.x,s.z,1.75,{treads:true}),false);
  }
  const stats=JSON.stringify({x:s.x,z:s.z,peak,nearPass,impacts,active:r.active});
  assert.ok(s.z<-64,stats);
  assert.ok(nearPass>2.1&&peak<4.5,stats);
  assert.ok(Math.abs(s.x)<.7,stats);
  assert.equal(impacts,0,stats);
 }finally{obstacles.splice(obstacles.indexOf(hazard),1)}
});

test('intro round trip keeps its existing return and parking flow',()=>{
 const s=travel.makeState(),events=[];
 const r=introRide(s,{turn:()=>travel.turnAround(s)});
 assert.equal(r.start(),true);
 for(let i=0;i<60*70&&r.mode==='running';i++){
  travel.tick(s,r.input({}),1/60,e=>events.push(e.type));
 }
 assert.equal(s.returns,1);
 assert.equal(s.stage,'home');
 assert.equal(s.speed,0);
 assert.equal(r.mode,'off');
 assert.ok(events.includes('depart')&&events.includes('salvage')&&events.includes('return'));
});
