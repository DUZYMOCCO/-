import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fresh,tick} from '../js/travel.mjs'
import {equip,forge} from '../js/company.mjs?v=5'
import {heirlooms} from '../js/memorial.mjs'
function fall(s,a){
 Object.assign(a,{hp:0,bleed:.01});tick(s,.05)
}
test('memorial follows a unique item through successive deaths and reserve storage',()=>{
 const s=fresh(),[a,b]=s.party
 assert.ok(equip(s,a,0));fall(s,a)
 assert.equal(heirlooms(s,a)[0].holder,null)
 assert.ok(equip(s,b,0,true));assert.ok(forge(s,b,0))
 assert.equal(heirlooms(s,a)[0].holder,b)
 fall(s,b);assert.ok(equip(s,s.reserve[0],0,true))
 const copy=JSON.parse(JSON.stringify(s))
 for(const deceased of copy.dead){
  const links=heirlooms(copy,deceased)
  assert.equal(links.length,1)
  assert.equal(links[0].holder.i,copy.reserve[0].i)
  assert.equal(links[0].item.tier,6)
 }
})
test('empty memorial and unarmed casualty do not invent a record',()=>{
 const s=fresh(),p=s.party[3]
 fall(s,p);assert.deepEqual(heirlooms(s,p),[])
})
