import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from '../vendor/r188/three.module.min.js';
import {sweepBox} from '../js/drive.js';
import {createRoadNetwork} from '../js/road-network.js';
import {planRoadside} from '../js/roadside-details.js';
import {buildRoadsideGardens,planRoadsideGardens} from '../js/roadside-gardens.js';

const data=JSON.parse(readFileSync(new URL('../assets/map/mihara_1km.json',import.meta.url),'utf8'));
const network=createRoadNetwork(data);
const buildings=data.b.map(([type,h,...a])=>{
  const x=a.filter((_,i)=>!(i%2)),z=a.filter((_,i)=>i%2);
  return {minX:Math.min(...x)/10,minZ:Math.min(...z)/10,maxX:Math.max(...x)/10,maxZ:Math.max(...z)/10};
});
const solids=buildings.concat(planRoadside(network,buildings));

test('Residential gardens leave the shoulders, intersections, buildings and road signs clear',()=>{
  const plan=planRoadsideGardens(network,solids);
  assert.ok(plan.length>75 && plan.length<155);
  assert.equal(new Set(plan.map(f=>f.id)).size,plan.length);
  assert.deepEqual(planRoadsideGardens(network,solids.slice().reverse()),plan);
  assert.deepEqual([...new Set(plan.map(f=>f.type))].sort(),['hedge','pots','wall']);
  const all=solids.concat(plan);
  for(const f of plan){
    assert.ok(f.low && f.kind==='garden' && f.source==='創作' && f.height<1.16);
    assert.ok(f.z<=-10 && f.z>-112);
    assert.equal(all.find(b=>b!==f && sweepBox(f,b,0,0)),undefined,f.id);
    for(let t=-f.w;t<=f.w;t+=.25){
      const x=f.x+f.ux*t,z=f.z+f.uz*t;
      assert.ok(!network.covers(x,z,f.l+.5),f.id);
      assert.ok(!network.branch(x,z,f.ux,f.uz,3.45),f.id);
    }
  }
});

test('Merged garden pages reduce foliage and masonry detail at distance and release their buffers',t=>{
  const group=new T.Group();
  const view=buildRoadsideGardens(T,group,[],(x,z)=>x*.01-z*.03,network,solids);
  assert.equal(new Set(group.children.map(m=>m.material)).size,1);
  assert.ok(group.children.length<=8);
  let triangles=0,released=0;
  for(const m of group.children){
    const g=m.geometry;
    assert.ok(Object.values(g.attributes).every(a=>a.array.every(Number.isFinite)));
    assert.ok(g.index.array.every(i=>i<g.attributes.position.count));
    triangles+=g.index.count/3;
    g.addEventListener('dispose',()=>released++);
  }
  assert.ok(triangles<21000);
  t.diagnostic(view.fixtures.length+' gardens, '+group.children.length+' pages, '+triangles+' triangles total');
  view.update(221,-106.7);
  assert.ok(group.children.some(m=>m.visible && m.geometry.drawRange.count===m.geometry.index.count));
  assert.ok(group.children.some(m=>m.visible && m.geometry.drawRange.count<m.geometry.index.count));
  assert.ok(group.children.filter(m=>m.visible).length<=5);
  view.update(900,-900);
  assert.ok(group.children.every(m=>!m.visible));
  const n=group.children.length;
  view.dispose();
  assert.equal(group.children.length,0);
  assert.equal(view.fixtures.length,0);
  assert.equal(released,n);
});
