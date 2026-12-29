import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tick,makeState} from './travel.js';
import {heightAt,obstacles,isBlocked,isRollOver,guardrailAt,railSegments,bounds} from './world.js';

const init=(x,z,heading,speed=6)=>Object.assign(makeState(),{x,z,heading,speed,y:heightAt(x,z),sourced:['salvage']});
function sim(s,drive,dt=1/60,seconds=.85){
  const x=s.x,z=s.z,events=[];let maxLift=0,slides=0,blocked=0,stall=0;
  for(let i=0;i<Math.round(seconds/dt);i++){
    tick(s,{drive},dt,e=>events.push(e));
    maxLift=Math.max(maxLift,s.treadLift??0);
    slides+=Boolean(s.obstacleScraping);
    blocked+=isBlocked(s.x,s.z,s.evacuationMode==='foot'?.38:1.75,{treads:s.evacuationMode!=='foot',destroyedRails:s.crushedRails});
    stall=Math.max(stall,s.blockageTime);
  }
  return {d:Math.hypot(s.x-x,s.z-z),events,maxLift,slides,blocked,stall};
}
const rail=railSegments.find(r=>r.x===7.1&&r.z===-87);
for(const hz of [30,60,120]){
  test('front, diagonal, and reverse crush exactly once; solid obstacles unchanged '+hz+'Hz',()=>{
    const dt=1/hz;
    for(const [heading,drive] of [[Math.PI/2,1],[.47,1],[Math.PI+.75,-1]]){
      const s=init(rail.x-2.09,rail.z,heading,6*drive);
      const r=sim(s,drive,dt);
      const hits=r.events.filter(e=>e.type==='railCrush');
      assert.ok(hits.some(e=>e.id===rail.id));assert.equal(hits.length,new Set(hits.map(e=>e.id)).size);
      assert.ok(r.d>2&&r.blocked===0&&r.stall===0);
      assert.ok(!r.events.some(e=>e.type==='impact'||e.type==='railScrape'));
      assert.ok(!guardrailAt(rail.x,rail.z,.38,s.crushedRails));
      const revisit=Object.assign(s,{x:rail.x-2.09,z:rail.z,heading:Math.PI/2,speed:6});
      assert.ok(!sim(revisit,1,dt,.4).events.some(e=>e.type==='railCrush'&&e.id===rail.id));
    }
    // The abandoned van now collapses. Use the fixed truss at the same yard.
    const obj=obstacles.find(o=>o.tag==='truss'),x=obj.x-obj.r-1.754;
    const head=sim(init(x,obj.z,Math.PI/2),1,dt);
    assert.ok(head.d<.1&&head.stall>.3&&!head.slides);
    const glance=sim(init(x,obj.z,.48),1,dt);
    assert.ok(glance.d>2&&glance.slides>0&&glance.blocked===0);
    assert.equal(glance.events.some(e=>e.type==='railCrush'),false);
  });
}
test('foot cannot crush; lower rocks and map boundary retain their own rules',()=>{
  const f=Object.assign(init(rail.x-.63,rail.z,Math.PI/2,3),{evacuationMode:'foot'});
  assert.ok(sim(f,1).d<.08);assert.equal(f.crushedRails.size,0);
  const low=obstacles.find(o=>isRollOver(o)&&!isBlocked(o.x,o.z,1.75,{treads:true}));
  const over=sim(init(low.x,low.z+3.5,0),1,1/60,1);
  assert.ok(over.d>2&&over.maxLift>0&&over.blocked===0);
  assert.ok(sim(init(bounds.x1-1.755,-350,Math.PI/2),1).d<.1);
});
test('a shallow front or reverse scrape preserves both approach and tangent travel',()=>{
  const o=obstacles.find(o=>o.tag==='truss'),x=o.x-o.r-1.90, angle=.61;
  for(const drive of [1,-1]){
    const s=init(x,o.z,angle+(drive<0?Math.PI:0),10*drive);
    const r=sim(s,drive,1/30,.2);
    assert.ok(r.slides>0 && r.blocked===0);
    assert.ok(s.x>x+.10, 'retains motion towards contact before sliding');
    assert.ok(s.z<o.z-1,'continues down the actual tangent');
    assert.ok(Math.abs(s.speed)>6,'does not apply the head-on brake during a scrape');
    assert.equal(r.events.filter(e=>e.type==='obstacleScrape').length,1);
  }
});
test('a dropped frame cannot tunnel through an isolated solid or the boundary',()=>{
  // Use the real road and real vehicle hull, but a temporary narrow obstacle
  // to ensure both frame endpoints are otherwise clear.
  const x=0,z=-70,o={x,z:z-4,r:.25,h:3,tag:'test'};
  assert.ok(!isBlocked(x,z,1.75,{treads:true,ignoreRails:true}));
  assert.ok(!isBlocked(x,z-10,1.75,{treads:true,ignoreRails:true}));
  obstacles.push(o);
  try{
    const s=init(x,z,0,21);
    const r=sim(s,1,.5,.5);
    assert.ok(s.z>=z-2&&s.z<z-1.99);
    assert.equal(r.blocked,0);
    assert.ok(r.events.some(e=>e.type==='impact'&&!e.edge));
  }finally{obstacles.pop()}
  const edge=init(bounds.x1-4,-350,Math.PI/2,21);
  const rim=sim(edge,1,.5,.5);
  assert.ok(edge.x<bounds.x1-1.75&&edge.x>bounds.x1-1.76);
  assert.ok(rim.events.some(e=>e.type==='impact'&&e.edge));
});
