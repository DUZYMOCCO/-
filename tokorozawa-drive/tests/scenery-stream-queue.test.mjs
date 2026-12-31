import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createSceneryBuildQueue,sceneryTouchesCell} from '../js/world-scenery.js';

test('scenery builders share a budget and stale staging is canceled without publication',()=>{
  let now=0,clean=0,closed=0,steps=0,published=[];
  const q=createSceneryBuildQueue(()=>now);
  function* build(id){
    try{
      for(let i=0;i<5;i++){now+=2;steps++;yield;}
      return id;
    }finally{closed++;}
  }
  const add=id=>q.add(id,build(id),v=>published.push(v),()=>clean++);
  add('rural');add('festival');add('rural');
  q.pump();
  assert.equal(steps,2);
  assert.deepEqual(published,[]);
  q.cancel('rural');
  assert.equal(clean,1);
  assert.equal(closed,1);
  for(let i=0;i<4;i++)q.pump();
  assert.deepEqual(published,['festival']);
  assert.equal(q.has('festival'),false);
  add('stale');
  q.pump();q.clear();
  assert.equal(closed,3);
  assert.equal(clean,2);
});

test('terrain invalidation covers seam blending but skips a neighboring kilometer',()=>{
  const site={minX:1028,maxX:1400,minZ:150,maxZ:440};
  assert.equal(sceneryTouchesCell(site,0,0),true);
  assert.equal(sceneryTouchesCell({...site,minX:1029},0,0),false);
  assert.equal(sceneryTouchesCell(site,1,0),true);
  assert.equal(sceneryTouchesCell(site,1,1),false);
});
