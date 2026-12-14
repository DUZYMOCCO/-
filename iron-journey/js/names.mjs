import {FIRST_NAMES,FAMILY_NAMES} from './name-pools.mjs?v=4'

// One shuffled starting position and a full scan guarantee a result even
// when repeated random draws would pick the same pair.
export function drawName(used,preferred='',random=Math.random){
 const count=preferred?FAMILY_NAMES.length:FIRST_NAMES.length*FAMILY_NAMES.length
 const start=Math.floor(random()*count)
 for(let pass=0;;pass++){
  for(let i=0;i<count;i++){
   const k=(start+i)%count
   const given=preferred||FIRST_NAMES[Math.floor(k/FAMILY_NAMES.length)]
   const name=given+'・'+FAMILY_NAMES[k%FAMILY_NAMES.length]+(pass?' '+(pass+1)+'世':'')
   if(!used.has(name)){used.add(name);return name}
  }
 }
}
const people=s=>[...s.party,...(s.reserve||[]),...s.dead,...(s.village?.board||[]).filter(Boolean)]
export const usedNames=s=>new Set(people(s).map(a=>a.name).filter(Boolean))
export const given=a=>a.name.split('・')[0]

export function ensureNames(s){
 if(s.nameVersion===1)return
 const all=people(s),used=new Set(),old=new Map(),byId=new Map()
 // Preserve valid full names first. Old suffixes such as マヤ・2 or レイ3
 // were serial numbers, not family names.
 const pending=[]
 for(const a of all){
  const name=a.name||''
  if(/^.+・[^0-9]+/.test(name)&&!used.has(name))used.add(name)
  else pending.push(a)
 }
 for(const a of pending){
  const prev=a.name||''
  a.name=drawName(used,prev.split('・')[0].replace(/\d+$/,''))
  if(prev)old.set(prev,old.has(prev)?null:a.name)
 }
 for(const a of all)if(a.i!=null)byId.set(a.i,a.name)
 for(const report of [s.battle,...(s.reports||[])]){
  for(const row of Object.values(report?.members||{}))row.name=byId.get(row.id)||row.name
 }
 for(const item of [...(s.legacy||[]),...(s.stock||[]),...all.flatMap(p=>p.gear||[])]){
  if(item?.owner)item.owner=byId.get(item.from)||old.get(item.owner)||item.owner
 }
 for(const r of s.relics||[])r.name=old.get(r.name)||r.name
 // Historical prose stays verbatim; ambiguous old nicknames are never guessed.
 s.nameVersion=1
}
