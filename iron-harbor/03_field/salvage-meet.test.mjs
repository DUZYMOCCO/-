import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SALVAGE_MEET,createSalvageMeet} from './salvage-meet.js';
const at={x:0,z:-222},road={x:0,z:-208},far={x:0,z:-198};
function memory(){const map=new Map();return {getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,String(v)),map};}
test('first visit plays Rock and PONCO by action, auto-advancing without input',()=>{
 const storage=memory(),meet=createSalvageMeet(storage);
 assert.equal(meet.step(road,4),null);
 assert.equal(meet.step(at,.6).speaker,'ロック');
 assert.equal(storage.getItem('iron-harbor:ponco:first-salvage:v1'),'seen');
 assert.equal(meet.step(at,3.8).speaker,'ロック');
 assert.equal(meet.step(at,4).speaker,'PONCO');
 assert.equal(meet.step(at,4).speaker,'ロック');
 assert.equal(meet.step(at,4).speaker,'PONCO');
 assert.equal(meet.step(at,4),null);
 assert.equal(meet.step(at,4),null);
 const texts=SALVAGE_MEET.lines.map(l=>l.text).join('');
 assert.match(texts,/ポンプ|制御盤|ハンドル/);
});
test('revisit in the same play and after reload stays quiet',()=>{
 const storage=memory(),first=createSalvageMeet(storage);
 assert.equal(first.step(at,.6).speaker,'ロック');
 const samePlay=createSalvageMeet(storage); // reload: same stored flag, fresh state
 assert.equal(samePlay.step(at,10),null);
 const secondVisit=first;
 assert.equal(secondVisit.step(far,10),null);
 assert.equal(secondVisit.step(at,10),null);
});
test('leaving before the first line may retry; leaving mid-scene drops the rest',()=>{
 const a=createSalvageMeet(memory());
 assert.equal(a.step(at,.2),null);
 assert.equal(a.step(at,.2),null);
 assert.equal(a.step(road,.3),null); // left before wait elapsed
 assert.equal(a.step(at,.6).speaker,'ロック');
 assert.equal(a.step(far,1),null); // beyond exit
 assert.equal(a.step(at,20),null); // no replay after leaving
 const b=createSalvageMeet(memory());
 assert.equal(b.step(at,.6).speaker,'ロック');
 assert.equal(b.step(at,4).speaker,'PONCO');
 assert.equal(b.step(far,.1),null);
 assert.equal(b.step(at,20),null);
});
test('threat or pause before starting does not consume the first visit',()=>{
 const meet=createSalvageMeet(memory());
 assert.equal(meet.step(at,2,true,false),null);
 assert.equal(meet.step(at,2,false,true),null);
 assert.equal(meet.step(road,.1),null);
 assert.equal(meet.step(at,.6).speaker,'ロック');
});
test('storage failure does not throw and still plays once per play',()=>{
 const broken={getItem(){throw new Error('blocked')},setItem(){throw new Error('blocked')}};
 const meet=createSalvageMeet(broken);
 assert.equal(meet.step(at,.6).speaker,'ロック');
 assert.equal(meet.step(far,1),null);
 assert.equal(meet.step(at,20),null);
});
test('outside the stockyard or already seen storage never starts',()=>{
 const storage=memory();storage.setItem('iron-harbor:ponco:first-salvage:v1','seen');
 const meet=createSalvageMeet(storage);
 assert.equal(meet.step(at,10),null);
 assert.equal(meet.active,false);
});
