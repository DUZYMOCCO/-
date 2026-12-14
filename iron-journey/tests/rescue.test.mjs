import test from 'node:test'
import assert from 'node:assert/strict'
import {newJourney,tick,options,retreat} from '../js/travel.mjs'
import {purpose,openingText} from '../js/purpose.mjs'
import {fieldLimit} from '../js/village.mjs'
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
 until(s,()=>s.phase==='交戦')
 assert.equal(s.party.length,6)
 assert.equal(s.enemies.length,2)
 retreat(s)
 until(s,()=>s.day===3)
 assert.equal(fieldLimit(s),6)
})
