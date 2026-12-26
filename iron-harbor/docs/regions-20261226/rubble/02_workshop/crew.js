import {mainPractice} from './main-practice.js';

const deepFreeze=obj=>{ for(const child of Object.values(obj))if(child&&typeof child==='object')deepFreeze(child);return Object.freeze(obj) }
export const CREW_ROSTER=deepFreeze({
  ponco:{name:'PONCO',kind:'堅実な運転手',sensor:{infrared:3,radar:2,sonar:1},range:3,identification:4,response:4,judgment:5,sharing:4,
    hit:3,drive:5,main:2,secondary:3,special:3,escort:4,taunt:2,command:5,attack:2,defense:12,reload:3,ammo:3,energy:3,plasma:2,underwater:2,loadingSupport:3,homingSupport:2,sniper:2,close:4},
  owl:{name:'フクロウ',kind:'何でも見えるが、決断が遅い観測屋',sensor:{infrared:5,radar:5,sonar:5},range:5,identification:5,response:1,judgment:4,sharing:5,
    hit:1,drive:2,main:1,secondary:1,special:2,escort:3,taunt:1,command:4,attack:0,defense:2,reload:1,ammo:1,energy:3,plasma:3,underwater:3,loadingSupport:1,homingSupport:5,sniper:3,close:1},
  flint:{name:'フリント',kind:'自分では見つけられないが、腕は抜群の砲手',sensor:{infrared:0,radar:0,sonar:0},range:0,identification:1,response:5,judgment:3,sharing:1,
    hit:5,drive:2,main:5,secondary:4,special:2,escort:2,taunt:2,command:3,attack:18,defense:0,reload:4,ammo:5,energy:2,plasma:1,underwater:1,loadingSupport:1,homingSupport:1,sniper:5,close:2},
  rivet:{name:'リベット',kind:'装填と引きつけが得意な水場の整備屋',sensor:{infrared:1,radar:2,sonar:4},range:2,identification:3,response:3,judgment:3,sharing:3,
    hit:2,drive:3,main:2,secondary:3,special:5,escort:5,taunt:5,command:3,attack:6,defense:16,reload:5,ammo:3,energy:3,plasma:5,underwater:5,loadingSupport:5,homingSupport:2,sniper:1,close:5}
})
export const CREW_SEATS=deepFreeze({cart:['driver','main','support'],skiff:['driver','main','secondary','special','support']})
export const CREW_SEAT_LABEL=Object.freeze({driver:'運転席',main:'主砲席',secondary:'副砲席',special:'特殊兵装席',support:'支援席'})
const own=(o,k)=>Object.hasOwn(o,k)
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
function emptyCrew(chassis){return Object.fromEntries((CREW_SEATS[chassis]??[]).map(k=>[k,null]))}
function initialCrew(chassis){return {...emptyCrew(chassis),...(chassis==='cart'?{driver:'ponco'}:{})}}
export function crewFor(state,chassis=state?.equipped?.chassis){
  if(!own(CREW_SEATS,chassis)||!state?.garage?.includes(chassis))return {}
  return state.crew===undefined?initialCrew(chassis):{...emptyCrew(chassis),...state.crew[chassis]}
}
export function validCrew(state){
  const assignments=state.crew
  if(assignments===undefined)return true
  if(!record(assignments)||Object.keys(assignments).length!==state.garage.length)return false
  const seen=new Set()
  return Object.entries(assignments).every(([chassis,seats])=>
    own(CREW_SEATS,chassis)&&state.garage.includes(chassis)&&record(seats)&&Object.keys(seats).length===CREW_SEATS[chassis].length&&
    Object.entries(seats).every(([seat,id])=>{
      if(!CREW_SEATS[chassis].includes(seat))return false
      if(id===null)return true
      if(typeof id!=='string'||!own(CREW_ROSTER,id)||seen.has(id))return false
      seen.add(id)
      return true
    }))
}
export function assignCrew(state,chassis,seat,id){
  if(!own(CREW_SEATS,chassis)||!state?.garage?.includes(chassis)||!CREW_SEATS[chassis].includes(seat)||
    (id!==null&&(typeof id!=='string'||!own(CREW_ROSTER,id)))||!validCrew(state))return state
  if(crewFor(state,chassis)[seat]===id||state.revision>=Number.MAX_SAFE_INTEGER)return state
  const crew=Object.fromEntries(state.garage.map(key=>[key,crewFor(state,key)]))
  if(id!==null)for(const seats of Object.values(crew))for(const slot of Object.keys(seats))if(seats[slot]===id)seats[slot]=null
  crew[chassis][seat]=id
  return {...state,crew,revision:state.revision+1}
}
// Fill a newly registered chassis without resetting previous assignments.
export function extendCrew(state,next){
  if(state.crew===undefined||next===state||state.garage.length===next.garage.length)return next
  return {...next,crew:{...state.crew,...Object.fromEntries(next.garage.filter(c=>!own(state.crew,c)).map(c=>[c,emptyCrew(c)]))}}
}
export function crewModifiers(state,chassis=state?.equipped?.chassis,weaponSeat='main'){
  const seats=crewFor(state,chassis),driver=CREW_ROSTER[seats.driver],gunner=CREW_ROSTER[seats[weaponSeat]],support=CREW_ROSTER[seats.support]
  return {attack:gunner?1+gunner.attack/100:weaponSeat==='main'?mainPractice(state.mainPractice).multiplier:1,defense:1+(driver?.defense??0)/100,
    reload:1-(gunner?.reload??0)*.04,loadingSupport:support?.loadingSupport??0,homingSupport:support?.homingSupport??0}
}
