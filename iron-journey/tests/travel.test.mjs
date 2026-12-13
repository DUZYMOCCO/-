import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fresh,options,medicine,retreat,tick} from '../js/travel.mjs'
import fs from 'node:fs'
import vm from 'node:vm'
const step=(s,n)=>{for(let i=0;i<20*n;i++)tick(s,.05)}
test('injuries are fatal and not rolled back at dawn',()=>{
 const s=fresh(),p=s.party[3]
 p.hp=0;p.bleed=.01;p.bonds[1]=1;s.party[1].bonds[3]=1
 tick(s,.05)
 assert.equal(s.dead[0],p)
 assert.ok(s.party[1].log[0].includes('形見'))
 s.phase='野営';s.time=111.99;tick(s,.05)
 assert.equal(s.party.length,30)
 assert.ok(!s.party.some(a=>a.i===p.i))
 assert.equal(s.dead.length,1)
})
test('medicine goes to the most urgent casualty',()=>{
 const s=fresh()
 Object.assign(s.party[0],{hp:0,bleed:6});Object.assign(s.party[3],{hp:-2,bleed:2})
 medicine(s);assert.equal(s.herbs,3);assert.equal(s.party[3].hp,65);assert.equal(s.party[0].hp,0)
})
test('rescuers form persistent mutual bonds',()=>{
 const s=fresh(),p=s.party[0];p.hp=0;p.bleed=10;step(s,6)
 const a=s.party.find(a=>a.rescues)
 assert.ok(p.hp>0);assert.equal(a.bonds[p.i],1);assert.equal(p.bonds[a.i],1)
})
test('retreat ends combat without claiming the reward',()=>{
 const s=fresh();s.land=4;step(s,29);retreat(s);step(s,1)
 assert.equal(s.phase,'野営');assert.equal(s.enemies.length,0);assert.ok(!s.won)
})
test('auto retreat leaves time for rescue',()=>{
 const s=fresh();s.safe=true;step(s,29)
 for(const p of s.party.slice(0,2))Object.assign(p,{hp:0,bleed:10})
 step(s,8);assert.equal(s.phase,'野営');assert.equal(s.dead.length,0)
})
test('next destination and serialized world state',()=>{
 const s=fresh();s.next=3;s.phase='野営';s.time=111.99
 const copy=JSON.parse(JSON.stringify(s));tick(copy,.05)
 assert.equal(copy.land,3);assert.equal(copy.next,-1);assert.equal(copy.day,2)
})
test('the journey continues after the demon king',()=>{
 const s=fresh()
 step(s,730)
 assert.ok(s.day>=6);assert.ok(s.won);assert.ok(!options(s).includes(4))
 assert.ok(s.party.every(p=>Number.isFinite(p.x+p.z+p.hp)))
 assert.equal(new Set([...s.party,...s.dead].map(p=>p.i)).size,s.party.length+s.dead.length)
})
test('loss of the whole company starts a successor company',()=>{
 const s=fresh()
 for(const a of s.party)Object.assign(a,{hp:0,bleed:.01})
 tick(s,.05);assert.equal(s.dead.length,30);assert.equal(s.party.length,12)
})
test('cache includes only present files',()=>{
 const self={}
 vm.runInNewContext(fs.readFileSync(new URL('../sw-assets.js',import.meta.url),'utf8'),{self})
 for(const f of self.GAME_ASSETS['iron-journey'].files)assert.ok(fs.existsSync(new URL('../'+f,import.meta.url)),f)
})
