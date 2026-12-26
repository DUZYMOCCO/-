import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {FAR_X,START,farRubble} from '../docs/regions-20261226/rubble/private-rubble-r180/rubble-far-procedural.js';

test('rubble distance is deterministic, bounded and cannot raise ground around the landmark',()=>{
 assert.ok(FAR_X.every((x,i)=>!i||x>FAR_X[i-1]));
 assert.equal(farRubble(613.1,-310).height,0);
 assert.equal(farRubble(START,100).height,0);
 const heights=[];
 for(const x of FAR_X)for(let z=-1234;z<=778;z+=21){
  const a=farRubble(x,z);
  assert.deepEqual(a,farRubble(x,z));
  assert.ok(a.height>=0&&a.height<56);
  heights.push(a.height);
 }
 assert.ok(Math.max(...heights)>24,'far ridges are not a flat field');
});

test('existing district entry pins the far module and enables it only for that district',()=>{
 const dir=new URL('../docs/regions-20261226/rubble/private-rubble-r180/',import.meta.url);
 const read=name=>readFileSync(new URL(name,dir),'utf8').replace(/\r\n/g,'\n');
 const m=JSON.parse(read('index.html').match(/<script type="importmap">(.*?)<\/script>/s)[1]).imports;
 for(const f of ['rubble-far-procedural.js','rubble-sea.js']){
  const k='./private-rubble-r180/'+f;
  assert.equal(m[k],k+'?v='+createHash('sha256').update(read(f)).digest('hex').slice(0,12));
 }
 assert.match(read('rubble-entrance.js'),/installRubbleSea\(host,\{regional:true\}\)/);
 assert.match(read('rubble-sea.js'),/proceduralFar=regional/);
});