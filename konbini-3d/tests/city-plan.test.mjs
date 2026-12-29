import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Scene} from '../vendor/r188/three.module.min.js';
import {blockId,localXZ,northUp} from '../js/city-plan.js';
import {planPages,createPlanGround} from '../js/plan-ground.js';

const read=file=>JSON.parse(readFileSync(new URL('../assets/map/plan/'+file+'.json',import.meta.url)));
const {areas,scale}=read('city'),near=read('local'),far=read('outer');

test('Each 2020 town code has game blocks with unique IDs and consistent phase totals',()=>{
  assert.equal(areas.length,165);
  assert.equal(new Set(areas.map(t=>t[0])).size,165);
  const counts=areas.map(()=>[0,0,0]),ids=new Set();
  for(const [index,id,phase,...rings] of [...near,...far]){
    const t=areas[index];
    assert.ok(t && rings.length && [0,1,2].includes(phase));
    const key=blockId(t[0],id);
    assert.ok(!ids.has(key),key);ids.add(key);
    counts[index][phase]++;
    for(const r of rings){
      assert.ok(r.length>=6 && !(r.length%2) && r.every(Number.isInteger));
      if(phase!==2)assert.ok(r.every(n=>Math.abs(n)<=2000*scale));
    }
  }
  for(const [i,t] of areas.entries()){
    assert.match(t[0],/^11208\d+$/);
    assert.deepEqual(counts[i],t[4],t[1]);
    assert.ok(t[4].some(Boolean) && t[5].length);
  }
  assert.equal(ids.size,3636);
  assert.deepEqual([near.filter(b=>b[2]===0).length,near.filter(b=>b[2]===1).length,far.length],[118,1044,2474]);
  assert.ok(far.every(b=>b[2]===2));
  assert.equal(areas.filter(t=>t[1].startsWith('美原町')).length,5);
});

test('North up is invertible and correctly locates the store and high school',()=>{
  for(const [x,z] of [[0,0],[329,80],[-1450,-1890],[5440,6610]]){
    const [e,d]=northUp(x,z),[a,b]=localXZ(e,d);
    assert.ok(Math.hypot(a-x,b-z)<1e-8);
  }
  assert.ok(Math.abs(northUp(100,0)[0]-10.452846)<1e-5);
  function inside(r,x,z){
    let result=false;
    for(let i=0,j=r.length-2;i<r.length;j=i,i+=2){
      if((r[i+1]>z)!==(r[j+1]>z) && x<(r[j]-r[i])*(z-r[i+1])/(r[j+1]-r[i+1])+r[i])result=!result;
    }
    return result;
  }
  for(const [x,z,name] of [[0,0,'美原町一丁目'],[329,80,'並木五丁目']]){
    const rows=near.filter(row=>row.slice(3).filter(r=>inside(r,x*scale,z*scale)).length%2);
    assert.equal(rows.length,1);
    assert.equal(areas[rows[0][0]][1],name);
    assert.equal(rows[0][2],0);
    if(!x)assert.equal(blockId(areas[rows[0][0]][0],rows[0][1]),'027001-007');
  }
});

test('Ground strokes follow only the planned polygons and keep holes across page boundaries',()=>{
  const page=planPages([
    [0,1,0,[0,0,10,0,10,10]],
    [0,2,1,[790,0,830,0,830,40,790,40],[800,10,810,10,810,20,800,20]],
    [0,3,2,[900,10,930,20,930,0]]
  ],2);
  assert.equal(page.length,2);
  let length=0;
  for(const {lines} of page)for(let i=0;i<lines.length;i+=4){
    const len=Math.hypot(lines[i]-lines[i+2],lines[i+1]-lines[i+3]);
    assert.ok(len<=10);length+=len;
  }
  assert.equal(length,100);
});

test('Only nearby line buffers are allocated, follow the DEM and are released on hide and exit',()=>{
  const scene=new Scene();
  const map=createPlanGround(scene,{isReady:()=>true,isOuterReady:()=>true,getGroundY:()=>21});
  const group=scene.getObjectByName('tokorozawa_plan');
  const p={travelMode:'drive',x:700,z:-1300};
  map.update(p,near,scale);
  assert.equal(group.children.length,1);
  const mesh=group.children[0];
  let freed=false,disposed=false;
  mesh.geometry.addEventListener('dispose',()=>freed=true);
  mesh.material.addEventListener('dispose',()=>disposed=true);
  assert.ok(Math.abs(mesh.geometry.attributes.position.getY(0)-21.135)<1e-5);
  map.update({...p,x:-1700,z:1700},near,scale);
  assert.ok(freed);
  map.update(null,near,scale);
  assert.equal(group.children.length,0);
  map.update(p,near,scale);
  map.dispose();
  assert.ok(disposed && !group.parent && !group.children.length);
});
