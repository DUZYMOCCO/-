import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRoadNetwork,streetBuildings} from '../js/road-network.js';
import {KITA_NAME,KITA_LOTS,KITA_GATE,kitaBounds,kitaTrees,kitaEdge} from '../js/kita-campus.js';
import {HOME_LOTS,WINGS} from '../js/home-plan.js';
import {sedan,sweepBox} from '../js/drive.js';
import {streetZ} from '../js/avenue.js';

const read=path=>JSON.parse(readFileSync(new URL('../assets/'+path,import.meta.url)));
const town=read('map/mihara_1km.json'),road=createRoadNetwork(town);
const bounds=kitaBounds();

test('the high school occupies the mapped campus across the avenue, leaving the civic gym and homes intact',()=>{
  const school=town.landmarks.find(p=>p.name===KITA_NAME);
  assert.deepEqual([school.x,school.z],[329.1,80]);
  assert.ok(road.school[0]<town.landmarks.find(p=>p.name==='体育館').x);
  assert.ok(WINGS[0].z<streetZ(school.x) && streetZ(school.x)<school.z);
  const seen=new Set();
  for(const [b,id] of streetBuildings(town.b,read('avenue/clearance.json'))){
    const k=parseInt(id,10);
    if(!KITA_LOTS.has(k))continue;
    seen.add(k);
    for(let i=2;i<b.length;i+=2){
      assert.ok(b[i]>=2100 && b[i]<4000 && b[i+1]>240 && b[i+1]<1700);
    }
  }
  assert.deepEqual(seen,KITA_LOTS);
  for(const i of [1717,...HOME_LOTS])assert.ok(!KITA_LOTS.has(i));
});

test('both traffic lanes, the crossing, and the walking path to the gate stay clear',()=>{
  assert.ok(bounds.every(b=>b.kind==='solid'&&!b.bldId));
  assert.equal(new Set(bounds.map(b=>b.id)).size,bounds.length);
  for(const b of bounds)for(const x of [b.minX,b.maxX])for(const z of [b.minZ,b.maxZ])
    assert.ok(!road.covers(x,z,.6),b.id);
  const trees=kitaTrees();
  for(const [x,z] of trees)assert.ok(road.canPlant(x,z));
  const objects=bounds.concat(trees.map(([x,z,s])=>({x,z,w:.19*s,l:.19*s})));
  for(const lane of [-1.96,1.96]){
    for(let x=217;x<449;x+=2){
      const car={...sedan,x,z:streetZ(x)+lane,yaw:1.584};
      for(const b of objects)assert.ok(!sweepBox(car,b,2,streetZ(x+2)-streetZ(x)));
    }
  }
  const walk={x:KITA_GATE,z:streetZ(KITA_GATE),yaw:0,w:.42,l:.42};
  for(const b of objects)assert.ok(!sweepBox(walk,b,0,31.8-walk.z));
  assert.ok(bounds.some(b=>sweepBox(walk,b,0,36-walk.z)));
  assert.ok(bounds.some(b=>sweepBox({...walk,x:308},b,0,kitaEdge(308)+1-walk.z)));
});
