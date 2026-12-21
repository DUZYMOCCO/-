import test from 'node:test';
import assert from 'node:assert/strict';
import {createEncounters,tick,claimLoot} from './encounters.js';
import {createWorkshop,validWorkshop,rideProfile,switchFrontKit} from '../02_workshop/workshop.js';
const frame=1/60;
const workshop=createWorkshop();
function scene({kind='rustling',id='critter',speed=11,loadout=rideProfile(workshop),travelX=0,z=-100,x=0,setup,blocked}={}){
  const b=loadout.front==='ram'?2:1.73;
  const s=createEncounters({spawns:[{id,kind,x,z:z-b-(.95*loadout.bodyWidth+.62*1.1+.04)}],loadout,townWatch:id==="raid"});
  setup?.(s);
  const p={x:travelX,z:z-speed*frame,heading:0,travelFrom:{x:0,z}};
  const v=tick(s,frame,p,{},blocked?{canSee:()=>false}:{});
  return {s,p,v,hit:v.events.find(e=>e.type==='tank_impact')};
}
test('heavy hull beats light at equal speed; a fast light hull can crush',()=>{
  const light=scene({speed:9});
  const heavyRide=rideProfile({...workshop,equipped:{...workshop.equipped,chassis:'skiff'}});
  const heavy=scene({speed:9,loadout:heavyRide});
  assert.ok(heavy.hit.amount>light.hit.amount);
  assert.equal(scene({speed:7}).hit.crushed,false);
  assert.equal(scene({speed:13}).hit.crushed,true);
  assert.ok(scene({speed:2}).s.enemies[0].hp===3);
});
test('ram adds damage, bumper keeps speed; front equipment validates and round-trips',()=>{
  const light=scene({speed:9});
  const ram=switchFrontKit(workshop,'ram'),bump=switchFrontKit(workshop,'bumper');
  assert.ok(validWorkshop(workshop)&&validWorkshop(JSON.parse(JSON.stringify(ram)))&&validWorkshop(bump));
  assert.equal(rideProfile(JSON.parse(JSON.stringify(ram))).front,'ram');
  assert.equal(switchFrontKit(workshop,'unknown'),workshop);
  assert.equal(validWorkshop({...workshop,equipped:{...workshop.equipped,front:'unknown'}}),false);
  assert.ok(scene({speed:9,loadout:rideProfile(ram)}).hit.amount>light.hit.amount);
  const impact=scene({speed:9,loadout:rideProfile(bump)}).hit;
  assert.equal(impact.amount,light.hit.amount);
  assert.ok(impact.retain>light.hit.retain);
});
test('turning alongside, retreating or barely moving does not crush',()=>{
  assert.equal(scene({speed:0,travelX:.2}).hit,undefined);
  assert.equal(scene({speed:-12}).hit,undefined);
  assert.equal(scene({speed:13,x:2}).hit,undefined);
  assert.equal(scene({speed:400}).hit,undefined);
});
test('excludes non-small creatures, outlaws, high flyers, buried creatures, walls and safe zones',()=>{
  for(const c of [{kind:'broadback'},{kind:'tideback'},{id:'outlaw:test'},{kind:'kitefin'},
    {setup:s=>s.enemies[0].lift=1.0},{setup:s=>s.enemies[0].buried=true},
    {setup:s=>s.evacuation.mode='foot'}, {blocked:true},{z:0}]){
    assert.equal(scene({...c,speed:19}).hit,undefined,JSON.stringify(c));
  }
});
test('crush produces ordinary loot exactly once and does not count as main-gun use',()=>{
  const {s,p,v}=scene({speed:14});
  assert.ok(v.events.some(e=>e.type==='drop'&&e.driveImpact));
  assert.ok(!v.events.some(e=>e.type==='pulse'||e.type==='main_fx'));
  assert.deepEqual(claimLoot(s,p),{scrap:1,shell:1});
  assert.equal(claimLoot(s,p),null);
  assert.ok(!tick(s,frame,p).events.some(e=>e.type==='tank_impact'));
});
test('a continuing overlap after a weak hit never ticks repeated damage',()=>{
  const {s,p,hit}=scene({speed:7});
  assert.ok(hit&&!hit.crushed);
  const last=s.enemies[0].hp;
  const next={...p,travelFrom:{x:p.x,z:p.z},z:p.z-7*frame};
  assert.equal(tick(s,frame,next).events.filter(e=>e.type==='tank_impact').length,0);
  assert.equal(s.enemies[0].hp,last);
});
test('raider kills credit defense without creating repeatable normal cargo',()=>{
  const {s,v}=scene({speed:15,id:"raid",setup:s=>{s.enemies[0].townRaider=true;}});
  assert.equal(s.watch.playerHits,1);
  assert.equal(s.drops.length,0);
  assert.ok(v.events.some(e=>e.type==='ram_shatter'));
});