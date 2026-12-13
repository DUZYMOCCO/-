import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fresh,tick,medicine,retreat} from '../js/travel.mjs'
import {upgrade,stats,forge,equip,promote,formation,potential,putAway,train} from '../js/company.mjs'
const run=(s,seconds)=>{for(let i=0;i<seconds*20;i++)tick(s,.05)}
test('0.1 save migrates once and preserves identity',()=>{
 const s=fresh();delete s.schema;delete s.gold;delete s.stock
 for(const p of s.party){delete p.gear;delete p.drill;delete p.talent}
 s.day=8;s.ward=2;s.party[0].kills=17
 upgrade(s);const p=s.party[0];equip(s,p,0);forge(s,p,0)
 const data=JSON.stringify(s)
 assert.equal(JSON.stringify(upgrade(JSON.parse(data))),data)
 assert.equal(p.kills,17);assert.equal(s.ward,2);assert.equal(p.gear[0].tier,6)
})
test('heirloom survives death and can be passed on without duplication',()=>{
 const s=fresh(),a=s.party[0],b=s.party[1]
 equip(s,a,1);a.hp=-2;a.bleed=.01;tick(s,.05)
 assert.equal(s.legacy[0].owner,a.name)
 assert.equal(equip(s,a,0,true),false)
 assert.ok(equip(s,b,0,true));assert.equal(s.legacy.length,0)
 forge(s,b,1);assert.equal(a.gear[1].tier,5);assert.equal(b.gear[1].tier,6)
 assert.ok(b.log[0].includes(a.name))
})
test('drills, talent awakening and skill persistence',()=>{
 const s=fresh(),a=s.party[0];a.talent=0
 train(a,0,1);const first=a.drill[0]
 a.hp=0;a.bleed=4;medicine(s);train(a,0,1)
 assert.equal(potential(a),'大器晩成');assert.ok(a.drill[0]>first*2)
 assert.equal(a.skill,0);assert.equal(a.saved,1)
})
test('forge cap, funds, class promotion',()=>{
 const s=fresh(),a=s.party[1]
 assert.equal(promote(s,a),false);a.level=3;assert.ok(promote(s,a));assert.equal(promote(s,a),false)
 s.gold=0;assert.equal(forge(s,a,0),false)
 s.gold=1e5;for(let i=0;i<30;i++)forge(s,a,1)
 assert.equal(a.gear[1].tier,28);assert.ok(stats(a).resist>.3)
})
test('stock overflow does not discard heirlooms',()=>{
 const s=fresh()
 for(let i=0;i<30;i++)putAway(s,{type:0,tier:12})
 putAway(s,{type:0,tier:1,owner:'テスト'})
 assert.equal(s.stock.length,24);assert.equal(s.legacy.length,1);assert.ok(s.gold>180)
})
test('formation does not change permanent roster order',()=>{
 const s=fresh();s.order=1
 assert.equal(formation(s)[0].job,2);assert.equal(s.party[0].i,0)
})
test('battle reports persist and match kill count and care',()=>{
 const s=fresh();run(s,60)
 const b=s.reports[0]
 assert.equal(b.outcome,'勝利');assert.equal(b.kills,8)
 assert.equal(b.aid,[...s.party,...s.dead].reduce((n,p)=>n+p.rescues,0))
 assert.equal(s.gold,180+b.gold);assert.equal(s.stock.length,3)
})
test('retreat gives no victory drop',()=>{
 const s=fresh();run(s,29);retreat(s)
 assert.equal(s.reports[0].outcome,'撤退');assert.equal(s.stock.length,2)
})

import {arrive,trade,demand,value} from '../js/caravan.mjs'
test('specialties sell at double price in the target region only',()=>{
 const s=fresh();assert.ok(!trade(s,'buy'));s.phase='野営';arrive(s)
 for(let i=0;i<5;i++)assert.ok(trade(s,'buy'))
 assert.ok(!trade(s,'buy'));assert.ok(!trade(s,'sell'))
 const balance=s.gold
 s.land=demand[0];arrive(s);assert.ok(trade(s,'sell'))
 assert.equal(s.gold-balance,5*value(0,s.land));assert.equal(s.cargo.length,0)
 assert.ok(!trade(s,'sell'))
})
test('meal applies for one expedition, fails after retreat',()=>{
 const s=fresh();s.phase='野営';arrive(s);assert.ok(trade(s,'feast'));assert.ok(!trade(s,'feast'))
 s.time=111.99;tick(s,.05);assert.ok(s.party.every(p=>p.fed))
 run(s,29);retreat(s);run(s,1);assert.ok(!trade(s,'feast'))
 s.time=111.99;tick(s,.05);assert.ok(s.party.every(p=>!p.fed))
})
test('post-combat rescue is counted before the party moves',()=>{
 const s=fresh();run(s,29);s.enemies=[]
 Object.assign(s.party[0],{hp:0,bleed:8})
 tick(s,.05);assert.equal(s.phase,'救護');assert.equal(s.reports.length,0)
 run(s,6);assert.equal(s.reports[0].aid,1);assert.equal(s.phase,'行軍')
})

import {wanderers,offer,encounter} from '../js/wanderers.mjs'
test('a caravan can help once, without spending medicine twice',()=>{
 const s=fresh();run(s,12)
 const g=wanderers(s)
 assert.ok(g.met);assert.ok(offer(s));assert.ok(!offer(s));assert.equal(s.herbs,4)
 const a=s.party[1];s.phase='交戦';a.hp=0;a.bleed=4;encounter(s,[a])
 assert.equal(g.aid,1);assert.equal(g.favor,0);assert.ok(a.hp>0)
 a.hp=0;encounter(s,[a]);assert.equal(a.hp,0)
})
test('travelling parties advance regardless of meeting',()=>{
 const s=fresh();const g=wanderers(s),to=g.next;s.day++;wanderers(s)
 assert.equal(g.land,to);assert.equal(g.visits,0)
})
