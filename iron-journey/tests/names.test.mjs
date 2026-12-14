import test from 'node:test'
import assert from 'node:assert/strict'
import {fresh,tick} from '../js/travel.mjs'
import {drawName,ensureNames} from '../js/names.mjs'
import {hire} from '../js/village.mjs'
import {FIRST_NAMES,FAMILY_NAMES} from '../js/name-pools.mjs'
function roster(s){return [...s.party,...s.dead,...s.reserve,...s.village.board.filter(Boolean)]}
function check(s){
 const list=roster(s).map(a=>a.name)
 assert.equal(list.length,new Set(list).size)
 for(const n of list)assert.match(n,/^.+・.+$/)
}
test('full human roster and fallback when random positions repeat',()=>{
 assert.equal(FIRST_NAMES.length*FAMILY_NAMES.length,16000)
 const used=new Set()
 for(let i=0;i<128;i++)drawName(used,'',()=>0)
 assert.equal(used.size,128)
 const all=new Set(FIRST_NAMES.flatMap(f=>FAMILY_NAMES.map(last=>f+'・'+last)))
 assert.match(drawName(all),/2世$/)
})
test('migration retains first names, restores report and heirloom references and is idempotent',()=>{
 const s=fresh();delete s.nameVersion
 s.party[0].name='アルト';s.party[1].name='アルト'
 s.reserve[1].name='シグル・3';s.village.board[0].name='ソフィ17'
 const d=s.party.pop();d.name='ミナ';s.dead.push(d)
 s.legacy=[{owner:'ミナ',from:d.i}]
 s.reports=[{members:{0:{id:0,name:'アルト'}}}]
 s.relics=[{name:'ミナ'}]
 ensureNames(s);check(s)
 assert.ok(s.party[0].name.startsWith('アルト・'))
 assert.ok(s.village.board[0].name.startsWith('ソフィ・'))
 assert.equal(d.name,s.legacy[0].owner);assert.equal(d.name,s.relics[0].name)
 assert.equal(s.reports[0].members[0].name,s.party[0].name)
 const copy=JSON.parse(JSON.stringify(s));ensureNames(copy);assert.deepEqual(copy,s)
})
test('no duplicates across hires, fallen soldiers, reserves, board and reinforcements',()=>{
 const s=fresh();s.gold=1e6;check(s)
 for(let i=0;i<50;i++){
  if(i<42)assert.ok(hire(s,0))
  Object.assign(s.party[5],{hp:0,bleed:.01})
  s.phase='野営';s.time=111.99;tick(s,.05);check(s)
 }
 assert.equal(s.dead.length,50)
})
