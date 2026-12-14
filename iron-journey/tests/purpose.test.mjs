import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fresh,tick} from '../js/travel.mjs?v=6'
import {purpose} from '../js/purpose.mjs'
test('opening mission and next destination agree with the journey',()=>{
 const s=fresh()
 assert.match(purpose(s).today,/薬を届ける/)
 assert.equal(purpose(s).tomorrow,1)
 s.day=3;assert.equal(purpose(s).tomorrow,4)
 s.next=5;s.phase='野営';s.time=111.99
 const next=purpose(s).tomorrow
 tick(s,.05);assert.equal(s.land,next);assert.equal(next,5)
})
test('objectives change after retreat, victory and collection',()=>{
 const s=fresh()
 s.fled=true;assert.match(purpose(s).today,/撤退/)
 s.won=true;s.day=3;assert.notEqual(purpose(s).tomorrow,4)
 assert.match(purpose(s).goal,/記念品/)
 s.relics=Array.from({length:6},(_,land)=>({land}))
 assert.match(purpose(s).goal,/次の旅/)
})
