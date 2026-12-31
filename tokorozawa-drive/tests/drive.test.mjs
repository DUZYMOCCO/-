import test from 'node:test';
import assert from 'node:assert/strict';
import {KonbiniActionGame,setTownColliders,setDynamicRubbleColliders,clearTownColliders} from '../js/engine.js';
import {Ragdolls} from '../js/ragdoll.js';
import {chaseDistance,fixture,pedestrianStep,sweepBox,sedan} from '../js/drive.js?v=34';
import {DestructionSim} from '../js/destruction-engine.js';
import * as THREE from '../vendor/r188/three.module.min.js';
import {collision} from '../scripts/traffic_probe.mjs';
import {chainPolylines,createTownLife} from '../js/town-life.js';

const wall={minX:70,maxX:100,minZ:85,maxZ:90,bldId:'first'};
function drive(x,z,yaw,kmh) {
  const g=new KonbiniActionGame();
  g.startSpectate();g.setTravelMode('drive');g.drainEvents();
  Object.assign(g.player,{x,z,yaw,carYaw:yaw,carSpeed:kmh/3.6});
  return g;
}
function run(g,hz) {
  for(let i=0;i<Math.ceil(hz*.12);i++){g.player.lastDriveInput=true;g.step(1/hz);}
  return g.drainEvents().filter(e=>e.type==='carRamImpact'||e.type==='carImpact');
}
test('settled demolition rubble keeps speed and ride height forwards and in reverse',t=>{
  t.after(clearTownColliders);
  const sim=new DestructionSim();
  for(let x=77;x<=83;x++)for(let z=76;z<=84;z++){
    sim.chunks.push({x,y:.69,z,rx:.16,ry:.1,rz:.13,hx:.52,hy:.1,hz:.38,panel:true,asleep:true});
  }
  const debris=sim.rubbleBounds();
  assert.equal(debris.length,63);
  assert.ok(debris.every(b=>b.rideHeight>.28&&b.rideHeight<=.52));
  const roadInput=(g,hz,dir,time)=>{
    let max=0;
    for(let i=0;i<hz*time;i++){
      g.movePlayer(dir,0,1/hz);g.step(1/hz);
      max=Math.max(max,g.player.rubbleRide);
    }
    return max;
  };
  for(const hz of [30,60,144])for(const dir of [-1,1]){
    clearTownColliders();
    const clean=drive(80,80,0,0);roadInput(clean,hz,dir,1);
    setDynamicRubbleColliders(debris);
    const g=drive(80,80,0,0);
    const height=roadInput(g,hz,dir,1);
    assert.equal(g.player.z,clean.player.z);assert.equal(g.player.carSpeed,clean.player.carSpeed);
    assert.ok(height>.2&&height<=.52,'car rides up onto the pile');
    roadInput(g,hz,dir,2);
    assert.ok(dir*(g.player.z-80)>10,'car can leave the pile from a stationary start');
    assert.ok(g.player.rubbleRide<.012,'car settles back to the road');
    assert.ok(!g.drainEvents().some(e=>e.kind==='rubble'&&e.type==='carImpact'));
  }
  setTownColliders([wall]);
  setDynamicRubbleColliders(debris);
  const blocked=drive(80,80,0,0);
  roadInput(blocked,60,1,3);
  assert.ok(blocked.player.z+sedan.l<=85.001,'intact wall still stops the car');
  blocked.warpToStore();
  assert.equal(blocked.player.rubbleRide,0);
});
test('front, grazing and rear impacts use normal speed at 30, 60 and 144 Hz',t=>{
  setTownColliders([wall]);t.after(clearTownColliders);
  for(const hz of [30,60,144]){
    for(const kmh of [0,15,50,70]){
      const g=drive(80,82.85,0,kmh),hits=run(g,hz);
      assert.equal(hits.length,kmh?1:0);
      assert.equal(hits[0]?.type==='carRamImpact',kmh===70);
      assert.ok(g.player.z+sedan.l<=85);
      if(kmh)assert.ok(g.player.carSpeed<0);
    }
    const graze=drive(80,83.46,75*Math.PI/180,70);
    const hits=run(graze,hz);
    assert.equal(hits.length,1);
    assert.equal(hits[0].type,'carImpact');
    assert.ok(Math.abs(hits[0].speed-5.033)<.001);
    assert.ok(graze.player.carSpeed>16);
    const rear=drive(80,82.8,Math.PI,-24);
    assert.equal(run(rear,hz)[0].zone,'rear');
  }
});
test('door blocks a sedan, chase retracts before the wall, repair works without a collapse',()=>{
  const g=drive(0,7.9,Math.PI,70);
  assert.equal(run(g,60)[0].id,'shop');
  assert.ok(g.player.z>=5.18+sedan.l);
  g.player.yaw=0;
  const d=chaseDistance(g.player);
  assert.ok(d<3 && g.player.z-d>5.18);
  assert.equal(g.destroyedBuildings,0);
  assert.equal(g.canRestore(),false);assert.ok(g.repairCar());
  assert.equal(g.player.damage.front,0);assert.equal(g.player.carSpeed,0);
});
test('thin fixtures cannot tunnel and restore resets their bend',()=>{
  let bend=0;
  const rail=fixture('rail',110,80,1.9,.04,(x,z)=>{bend=z});
  const g=drive(110,77.5,0,70);
  g.roadBodies=[rail];
  assert.equal(run(g,20)[0].kind,'rail');
  assert.ok(bend>.8);assert.ok(g.canRestore());rail.reset();assert.equal(bend,0);
  assert.ok(sweepBox({x:110,z:70,yaw:0,...sedan},rail,0,20));
});
test('ram chips then breaks only its target and clears delayed fragments on restore',()=>{
  const sim=new DestructionSim();
  const a=sim.registerBuilding({...wall,id:'first',cx:85,cz:87,h:6});
  const b=sim.registerBuilding({...wall,id:'next',cx:85,cz:89,h:6});
  const event={id:a.id,x:84,z:85,nx:0,nz:-1,speed:10};
  assert.equal(sim.ram(event),null);assert.ok(sim.glassShards.length);
  assert.equal(sim.ram({...event,speed:19}),a);
  assert.ok(a.destroyed&&!b.destroyed);
  assert.ok(sim.chunks.some(c=>c.delay>.5));assert.equal(sim.fallingParts.length,0);
  for(let i=0;i<150;i++)sim.step(1/30);
  assert.ok(sim.chunks.filter(c=>c.panel&&c.asleep).length>10);
  assert.ok(sim.chunks.filter(c=>c.panel&&c.asleep).every(c=>Math.abs(c.x-84)>=2.09));
  assert.ok(sim.panelContact);
  assert.ok(sim.rubbleBounds().length>0);
  assert.ok(!b.destroyed);sim.reset();
  assert.equal(sim.rubbleBounds().length,0);
  assert.equal(sim.panelContact,null);
  assert.ok(!a.destroyed&&!sim.chunks.length&&!sim.glassShards.length&&!sim.pileGrid.size);
});
test('pedestrians see approaching cars, step clear, fall and stand after contact',()=>{
  const p={},car=drive(90,60,0,65).player;
  const alert=pedestrianStep(p,90.2,68,car,.05);
  assert.ok(alert.alert>0&&alert.x>0);
  const sim=new Ragdolls();
  const r=pedestrianStep(p,90,62,car,.05,sim);
  assert.ok(r.active);
  for(let i=0;i<10;i++)sim.step(.05,null);
  const d=sim.active.get(p);
  assert.ok(d.parts.hips.origin.z>62);
  assert.ok(d.parts.armL.q.angleTo(d.parts.chest.q)>.1);
  for(let i=0;i<120 && sim.active.size;i++)sim.step(.05,null);
  assert.ok(!p.reaction.active);
  assert.equal(sim.stats().bodies,0);
});
test('traffic brakes and honks, reacts to impact and resets damage',()=>{
  const life=createTownLife(THREE,new THREE.Group(),()=>0);
  const b=life.traffic[2],speed=Math.hypot(b.vx,b.vz);
  let horns=0;
  const info={x:b.x+Math.sin(b.yaw)*8,z:b.z+Math.cos(b.yaw)*8,drive:true,car:{carYaw:0,carSpeed:0},horn:()=>horns++};
  Object.assign(info.car,{x:info.x,z:info.z});
  life.update(.05,0,info);
  assert.ok(Math.hypot(b.vx,b.vz)<speed && horns===1);
  b.strike({strength:.9,nx:1,nz:0,speed:19});
  assert.ok(b.shiftX<0 && b.spin!==0 && b.dent>0);
  life.restore();assert.equal(life.getStats().damaged,0);
  life.dispose();
});

test('oncoming traffic is shoved sideways without slowing the normal player car',()=>{
  for(const hz of [30,60,144]) for(const kmh of [20,50,70]) for(const offset of [0,1.25]){
    const row=collision(hz,kmh,offset);
    assert.ok(Math.abs(row.exitSpeed-kmh)<1e-8);
    assert.ok(row.atHalf>1 && row.hits>=1);
    assert.ok(row.maxDepth<.001);
  }
});

test('trial sweeps all obstacles without kick or losing speed; normal walls remain solid',t=>{
  t.after(clearTownColliders);
  const g=drive(80,82.7,0,25.2);
  const impacts=[];
  const trial={seen:new WeakSet(),hit:e=>impacts.push(e)};
  const objects=Array.from({length:10},(_,i)=>fixture('pole',80,85+i*.03,.16,.16,()=>{},
    {breakaway:true,id:'fixture'+i}));
  setTownColliders([wall]);
  g.roadBodies=objects;
  for(let i=0;i<70;i++){g.player.lastDriveInput=true;g.step(1/60,trial);}
  assert.ok(g.player.z>90);
  assert.equal(g.player.carSpeed,7);
  assert.equal(g.player.damage.serial,0);
  assert.equal(impacts.filter(e=>e.id==='first').length,1);
  assert.equal(objects.filter(b=>b.broken).length,10);
  const normal=drive(80,82.7,0,25.2);
  run(normal,60);
  assert.ok(normal.player.z<85-sedan.l && normal.player.carSpeed<7);
});

test('a gentle push stops at a wall, and restoration clears momentum',t=>{
  const life=createTownLife(THREE,new THREE.Group(),()=>0);
  t.after(()=>{life.dispose();clearTownColliders();});
  const b=life.traffic[2],z=b.z;
  const barrier={minX:b.x-9,maxX:b.x+9,minZ:z+1.15,maxZ:z+1.5,bldId:'verge'};
  setTownColliders([barrier]);
  b.push(0,-1,1.4,0);
  assert.ok(b.pushZ>0 && b.dent===0);
  b.strike({nx:0,nz:-1,strength:.45,speed:11});
  for(let i=0;i<20;i++){
    life.update(1/30,0,null);
    assert.ok((sweepBox(b,barrier,0,0)?.depth||0)<.001);
  }
  assert.equal(b.pushZ,0);
  life.restore();
  const repaired=life.traffic[2];
  for(const k of ['pushX','pushZ','shiftX','shiftZ','spin','dent','hold'])assert.equal(repaired[k],0);
});

test('joining a late road endpoint revisits skipped candidates in greedy order',()=>{
  const lines=[[[0,0],[10,0]],[[30,0],[20,0]],[[10,0],[20,0]],[[-5,0],[0,0]],[[0,50],[5,50]]];
  const before=structuredClone(lines);
  const chains=chainPolylines(lines,.01);
  assert.deepEqual(chains.map(r=>r.len),[35,5]);
  assert.deepEqual(chains[0].pts,[[-5,0],[0,0],[10,0],[20,0],[30,0]]);
  assert.deepEqual(lines,before);
});

test('trees, signs and rails give way in one sweep at a nudge or full speed and restore cleanly',()=>{
  for(const kmh of [4,70])for(const kind of ['wood','pole','rail']){
    let pose=null, strikes=0;
    const body=fixture(kind,112,75,.22,.22,(x,z,ev)=>{pose=[x,z];if(ev)strikes++;},{breakaway:true,id:'breakaway-'+kind});
    const g=drive(112,72.6,0,kmh);
    g.roadBodies=[body];
    const hits=run(g,60);
    assert.equal(hits.length,1);
    assert.equal(hits[0].id,'breakaway-'+kind);
    assert.equal(strikes,1);
    assert.ok(body.broken && g.canRestore());
    assert.ok(pose[1]>.5 && g.player.carSpeed>0);
    if(kmh===70)assert.ok(g.player.z>74.4);
    body.reset();
    assert.equal(body.broken,false);
    assert.equal(body.damage,0);
    assert.deepEqual(pose,[0,0]);
  }
});
test('drive grade and HUD altitude use the rendered road callback, not the terrain fallback',()=>{
  const g=drive(100,70,0,18);
  g.getGroundY=()=>0;
  g.getDriveSurfaceY=(_,z)=>12+(z-70)*.1;
  g.player.lastDriveInput=true;g.step(.05);
  assert.equal(g.player.elevationM,12);
  assert.ok(Math.abs(g.player.gradePct-10)<1e-8);
  assert.ok(g.player.carSpeed<5);
});
