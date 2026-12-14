import test from 'node:test'
import assert from 'node:assert/strict'
import {newJourney,tick,options,retreat} from '../js/travel.mjs'
import {purpose,openingText} from '../js/purpose.mjs'
import {hire,invite,enlist,fieldLimit} from '../js/village.mjs'
function until(s,check){
 for(let i=0;i<4000;i++){
  if(check())return
  tick(s,.05)
 }
 assert.fail(s.day+' '+s.phase)
}
test('湖畔の迷子は途中で再開でき、戦わずに家族に送り届ける',()=>{
 let s=newJourney()
 assert.deepEqual(s.party.map(a=>a.job),[0,1,3,2])
 assert.doesNotMatch(openingText(s),/魔王|三十/)
 for(const stage of ['search','trail','found','escort','home','done']){
  until(s,()=>s.beginnings.stage===stage)
  assert.equal(s.enemies.length,0)
  assert.ok(purpose(s).today)
  assert.doesNotMatch(purpose(s).goal,/魔王/)
  s=JSON.parse(JSON.stringify(s))
 }
 assert.equal(s.visits,1)
 assert.equal(s.relics[0].name,s.party[1].name)
 assert.equal(s.relics[0].title,'赤いリボン')
 assert.equal(s.party.length,4)
 assert.equal(s.dead.length,0)
})
test('依頼に合わせて遠征枠と要塞を開放する',()=>{
 const s=newJourney()
 // 0.7 saves without the free-traveler flag keep the original growth curve.
 delete s.free
 for(const n of [4,6,8,11,14,17,20]){
  assert.equal(fieldLimit(s),n)
  assert.equal(options(s).includes(4),n===20)
  assert.ok(s.party.length<=n)
  if(n<20)assert.doesNotMatch(purpose(s).goal,/魔王/)
  const day=s.day
  until(s,()=>s.day>day)
 }
})
test('撤退では遠征枠が増えない',()=>{
 const s=newJourney()
 delete s.free
 until(s,()=>s.phase==='交戦')
 assert.equal(s.party.length,6)
 assert.equal(s.enemies.length,2)
 retreat(s)
 until(s,()=>s.day===3)
 assert.equal(fieldLimit(s),6)
})
test('酒場で誘った旅人のみが翌朝から同行し、満員なら待機する',()=>{
 const s=newJourney()
 assert.equal(s.reserve.length,0)
 assert.equal(hire(s,0),false)
 assert.equal(invite(s,0),false)
 until(s,()=>s.visits===1)
 s.gold=5000
 for(let i=0;i<3;i++)assert.ok(invite(s,i))
 assert.equal(invite(s,0),false)
 assert.equal(s.village.plans.length,2)
 until(s,()=>s.day===2)
 assert.equal(s.party.length,6)
 assert.equal(s.reserve.length,1)
 assert.equal(enlist(s),false)
})
test('手紙を保留しても旅を続けられ、入隊時に仲間を引き継ぐ',()=>{
 let s=newJourney()
 for(let i=1;i<=6;i++){
  until(s,()=>s.visits===i)
  assert.equal(s.party.length,4)
  assert.equal(hire(s,0),false)
 }
 assert.ok(options(s).includes(4))
 const free=structuredClone(s)
 free.next=4
 until(free,()=>free.won)
 assert.ok(free.free)
 s=JSON.parse(JSON.stringify(s))
 const ids=s.party.map(p=>p.name)
 assert.ok(enlist(s))
 assert.equal(enlist(s),false)
 assert.ok(hire(s,0))
 until(s,()=>s.day===7)
 assert.deepEqual(s.party.slice(0,4).map(p=>p.name),ids)
 assert.equal(s.party.length,7)
})
