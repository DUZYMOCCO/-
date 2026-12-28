import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Ragdolls} from '../js/ragdoll.js?v=25';
import {pedestrianStep,sedan,sweepBox} from '../js/drive.js?v=25';

const impact={speed:14,dx:0,dz:1,side:1,stride:.1};
const empty={active:0,bodies:0,joints:0,rising:0,surfaces:0};
function checkLengths(d){
  for(const part of Object.values(d.parts)){
    const parent=d.parts[part.spec.parent];
    if(parent)assert.ok(Math.abs(parent.origin.distanceTo(part.origin)-part.spec.delta.length()*d.scale)<1e-6);
  }
}
const ground=(x,z)=>.06*(z-80)+.04*(x-80)+1;
for(const shop of [false,true]){
  test((shop?'Customer':'Street rig')+' has 16 dynamic parts, directional hinges, slope and wall contact, then releases',()=>{
    const wall={x:80,z:81.9,l:.15,w:7,kind:'fence',height:3};
    const sim=new Ragdolls(ground,()=>[wall]);
    const actor={heightScale:shop?1.09:.95,state:'entering'};
    const d=sim.start(actor,shop,80,80,.5,impact);
    const world=sim.world;
    assert.equal(world.constraints.length,15);
    assert.equal(world.bodies.filter(b=>b.mass>0).length,16);
    assert.equal(d.joints.filter(j=>j.stop).length,4);
    const flex=[];
    let reach=0;
    for(let i=0;i<300 && d.phase==='physics';i++){
      sim.step(1/60,null);
      checkLengths(d);
      for(const {body,spec,local} of Object.values(d.parts)){
        const b=body.position;
        assert.ok(b.y>ground(b.x,b.z));
        reach=Math.max(reach,b.z);
        if(spec.hinge){
          const angle=2*Math.atan2(local.x,local.w);
          const value=spec.hinge*Math.atan2(Math.sin(angle),Math.cos(angle));
          assert.ok(value>-.16 && value<2.52);
          flex.push(value);
        }
      }
    }
    assert.ok(reach>81.55 && reach<81.75);
    assert.ok(Math.max(...flex)>1 && d.contacts>0 && sim.thud);
    assert.equal(d.phase,'rising');
    assert.ok(d.quiet>.26);
    assert.equal(world.constraints.length,0);
    assert.ok(world.bodies.every(b=>!b.mass));
    for(let i=0;i<70;i++){sim.step(1/60,null);checkLengths(d);}
    assert.equal(actor.reaction.active,false);
    assert.equal(shop?actor.reaction.resumeDoor:actor.reaction.returning,true);
    assert.deepEqual(sim.stats(),empty);
    assert.equal(world.bodies.length,0);
  });
}

test('Same fixed steps at 30, 60 and 144 Hz, but an extra impulse changes the elbow and hand trajectory',()=>{
  function sample(hz,impulse=false){
    const sim=new Ragdolls();
    const d=sim.start({},false,80,80,.5,impact);
    if(impulse)d.parts.handL.body.velocity.x+=6;
    for(let i=0;i<hz/2;i++)sim.step(1/hz,null);
    const {foreL,handL}=d.parts;
    const result=[...handL.origin.toArray(),...foreL.local.toArray()];
    sim.reset();
    return result;
  }
  const base=sample(30);
  assert.deepEqual(sample(60),base);
  assert.deepEqual(sample(144),base);
  const alt=sample(60,true);
  assert.ok(alt.some((v,i)=>Math.abs(v-base[i])>.01));
});

test('70 km/h through a contact: pedestrian separates from moving car, settles and returns to route',()=>{
  const sim=new Ragdolls(),actor={},car={x:80,z:77.2,carSpeed:70/3.6,carYaw:0};
  let d,landed=false;
  for(let i=0;i<240;i++){
    car.z+=car.carSpeed/30;
    sim.step(1/30,car);
    if(!d){
      pedestrianStep(actor,80.2,80,car,1/30,sim,false,.5);
      d=sim.active.get(actor);
    }else if(d.phase==='rising'){
      landed=true;
      assert.equal(sweepBox({...d.standing,w:.31,l:.31,yaw:0},{...sedan,...car,yaw:0},0,0),null);
      if(!sim.active.size)break;
    }
  }
  assert.ok(d && landed && d.contacts>0 && d.start.y<.6);
  assert.deepEqual(sim.stats(),empty);
  assert.ok(actor.reaction.returning);
  for(let i=0;i<600;i++)pedestrianStep(actor,80.2,80,null,.05,sim);
  assert.ok(!actor.reaction.returning && Math.hypot(actor.reaction.x,actor.reaction.z)<1e-6);
});

test('Concurrent falls share terrain and collide with each other, removal and reset flush the world',()=>{
  const sim=new Ragdolls(),a={},b={};
  const one=sim.start(a,false,80,80,0,impact);
  const two=sim.start(b,true,80.57,80,0,{...impact,side:-1});
  const world=sim.world;
  let contact=false;
  const group=new Set(Object.values(one.parts).map(p=>p.body));
  const other=new Set(Object.values(two.parts).map(p=>p.body));
  for(let i=0;i<20;i++){
    sim.step(1/60,null);
    contact ||= world.contacts.some(c=>group.has(c.bi)&&other.has(c.bj)||group.has(c.bj)&&other.has(c.bi));
  }
  assert.ok(contact);
  assert.equal(world.constraints.length,30);
  assert.equal(sim.stats().bodies,32);
  assert.equal(sim.surfaces.size,4);
  sim.remove(a);
  assert.equal(sim.stats().bodies,16);
  assert.equal(world.constraints.length,15);
  assert.equal(a.reaction,undefined);
  sim.reset();sim.reset();
  assert.deepEqual(sim.stats(),empty);
  assert.equal(world.bodies.length,0);
  assert.equal(world.constraints.length,0);
  assert.equal(sim.world,null);
  assert.equal(b.reaction,undefined);
});

test('A new impact during get-up resumes from the measured pose and preserves the original route anchor',()=>{
  const sim=new Ragdolls(),actor={};
  const d=sim.start(actor,false,80,80,0,impact);
  for(let i=0;i<180 && d.phase==='physics';i++)sim.step(1/60,null);
  assert.equal(d.phase,'rising');
  for(let i=0;i<24;i++)sim.step(1/60,null);
  const {x,z}=d.parts.hips.origin;
  sim.step(1/120,{x,z:z-2.3,carSpeed:8,carYaw:0});
  const next=sim.active.get(actor);
  assert.equal(next.phase,'physics');
  assert.equal(sim.world.constraints.length,15);
  assert.equal(next.anchorZ,80);
  assert.ok(next.parts.hips.origin.distanceTo(d.parts.hips.origin)<.15);
  sim.reset();
  assert.deepEqual(sim.stats(),empty);
});
