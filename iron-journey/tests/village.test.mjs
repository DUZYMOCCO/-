import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fresh,tick} from '../js/travel.mjs'
import {prepareVillage,candidates,hire,build,schedule,fee,income} from '../js/village.mjs'
import {equip,forge} from '../js/company.mjs'
function next(s){s.phase='野営';s.time=111.99;tick(s,.05)}
test('old saves get the village once, with unique soldier IDs',()=>{
 const s=fresh();delete s.village;delete s.reserve;s.serial=82
 prepareVillage(s);prepareVillage(s)
 assert.deepEqual(s.reserve.map(a=>a.i),[112,113,114])
})
test('the same recruit cannot be bought twice, offers refresh after dawn',()=>{
 const s=fresh(),a=candidates(s)[0],price=fee(a)
 assert.ok(hire(s,0));assert.ok(!hire(s,0));assert.equal(s.gold,180-price)
 assert.equal(s.reserve.at(-1),a)
 assert.ok(!hire(s,4)||s.gold>=0)
 next(s);assert.notEqual(candidates(s)[0].name,a.name)
})
test('one reserved seat per participant, no trading out a standard bearer or casualty',()=>{
 const s=fresh();s.party[4].hp=0
 assert.ok(!schedule(s,30,0));assert.ok(!schedule(s,30,4))
 assert.ok(schedule(s,30,1));assert.ok(!schedule(s,31,1));assert.ok(!schedule(s,30,2))
 assert.ok(!schedule(s,31,-1))
})
test('orders survive reload; gear, bonds and experience follow the person',()=>{
 let s=fresh();s.ward=2;s.party[2].kills=8;s.party[2].bonds[1]=3
 assert.ok(equip(s,s.reserve[0],0));assert.ok(forge(s,s.reserve[0],0))
 assert.ok(schedule(s,30,2));s=JSON.parse(JSON.stringify(s));next(s)
 assert.equal(s.party[2].i,30);assert.equal(s.party[2].gear[0].tier,6)
 assert.equal(s.reserve.at(-1).kills,8);assert.equal(s.reserve.at(-1).bonds[1],3)
 assert.equal(s.ward,-1);assert.equal(s.village.plans.length,0)
})
test('death cannot be avoided with next-day transfer',()=>{
 const s=fresh();assert.ok(schedule(s,30,2))
 Object.assign(s.party[2],{hp:0,bleed:.01});tick(s,.05);next(s)
 assert.equal(s.dead[0].i,2);assert.ok(s.party.some(a=>a.i===30))
 assert.equal(s.party.length,30);assert.ok(!s.reserve.some(a=>a.i===2))
})
test('auto reinforcement may be disabled and manual replacement is possible',()=>{
 const s=fresh();s.village.auto=false;s.party.pop();next(s)
 assert.equal(s.party.length,29);assert.ok(schedule(s,30,-1));assert.ok(!schedule(s,31,-1))
 next(s);assert.equal(s.party.length,30)
})
test('village production settles once each morning with level limits',()=>{
 const s=fresh();s.gold=5000;s.herbs=0
 for(const i of [0,1,2]){for(let n=0;n<3;n++)assert.ok(build(s,i));assert.ok(!build(s,i))}
 const before=s.gold,{net}=income(s);next(s)
 assert.equal(s.gold,before+net);assert.equal(s.herbs,2);assert.equal(s.reserve[0].xp,3)
 tick(s,.05);assert.equal(s.gold,before+net)
})

import {accept,advance} from '../js/guild.mjs'
test('guild only counts actions after acceptance, once per job per day',()=>{
 const s=fresh(),gold=s.gold
 assert.ok(accept(s,'kill'));assert.ok(!accept(s,'save'))
 advance(s,'save');advance(s,'kill',9)
 assert.equal(s.guild.active.progress,9);assert.equal(s.gold,gold)
 advance(s,'kill',1,s.party[2]);advance(s,'kill',1)
 assert.equal(s.guild.done,1);assert.equal(s.gold,gold+180)
 assert.ok(!accept(s,'kill'));next(s);assert.ok(accept(s,'kill'))
})
test('guild convoy must get to its specific destination',()=>{
 const s=fresh();accept(s,'arrive')
 advance(s,'arrive');assert.equal(s.guild.done,0)
 s.next=s.guild.active.land;next(s)
 s.d=121.99;s.fought=true;tick(s,.05)
 assert.equal(s.guild.done,1)
})
test('guild hunting records actual battles across days',()=>{
 const s=fresh();accept(s,'kill')
 for(let i=0;i<3200;i++)tick(s,.05)
 assert.ok(s.guild.done>=1)
})
