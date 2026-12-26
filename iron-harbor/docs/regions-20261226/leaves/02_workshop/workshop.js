import {validMainPractice} from './main-practice.js';
import {extendCrew,validCrew} from './crew.js'
// Hidden-town workshop. Plain JSON states, immutable transitions, no DOM or clock.
// A roll is a function of the workshop seed and the *next* serial, not of elapsed time.
export const DEFAULT_KEY = 'metal-tank-trial-20261226:workshop:v2'
export const MATERIALS = Object.freeze({ scrap:'鉄片', shell:'鉄殻', coil:'導線束' })
const MATERIAL_KEYS = Object.keys(MATERIALS)
export const RECIPES = Object.freeze({
  patch: { label:'継ぎ板の装甲', cost:{scrap:2}, base:22, mass:3, color:'#c76b38', blurb:'軽く、小回りを残せる。' },
  shell: { label:'鉄殻の装甲', cost:{scrap:1, shell:1}, base:41, mass:7, color:'#749492', blurb:'重いけれど、深く身を守る。' }
})
export const CHASSIS = Object.freeze({
  cart: {
    label:'手製の初号車', wheels:4, capacity:5, bodyWidth:1, hullMass:6,
    speed:1, accel:1, turn:1, maxHp:100,
    terrain:{road:1, sand:1, snow:1, forest:1, shallow:1},
    blurb:'廃材をつないだ四輪。細い森の道でも、くるりと回れる。'
  },
  skiff: {
    label:'旧型の渡り車', wheels:6, capacity:9, bodyWidth:1.17, hullMass:11,
    speed:.91, accel:.90, turn:.79, maxHp:108,
    terrain:{road:1, sand:1.24, snow:1.16, forest:.88, shallow:1.56},
    blurb:'河口に眠っていた幅広の六輪。浅瀬と砂に強いが、小回りは苦手。'
  }
})
export const ENGINE_TYPES=Object.freeze({
  stock:Object.freeze({label:'標準機', power:100, mass:0, reserve:0, speed:1, accel:1, terrain:{}}),
  compact:Object.freeze({label:'軽量機', power:76, mass:0, reserve:1, speed:1.015, accel:.85, terrain:{sand:.94,snow:.89,shallow:.84}}),
  torque:Object.freeze({label:'重トルク機', power:138, mass:2, reserve:0, speed:1.035, accel:1.18, terrain:{sand:1.08,snow:1.10,shallow:1.18}}),
})
export const FRONT_KITS=Object.freeze({
  none:{label:'なし',detail:'標準の前面。'},
  ram:{label:'ラム',detail:'体当たりの威力が上がり、少し手前で当たる。'},
  bumper:{label:'補強バンパー',detail:'当たっても速度を保ちやすい。小型を続けて抜くときに。'}
});
export function switchFrontKit(state,front){
  if(!has(FRONT_KITS,front)||front===(state.equipped.front??'none'))return state;
  return evolve(state,{equipped:{...state.equipped,front}});
}
export function loadoutStatus(state,proposal={}){
  const {chassis,armor,engine='stock'}={...state.equipped,...proposal};
  const base=CHASSIS[chassis],part=state.parts.find(p=>p.id===armor),m=ENGINE_TYPES[engine];
  if(!base||!m)return {ok:false};
  const load=(part?.mass??0)+m.mass, limit=base.capacity+3+m.reserve;
  return {ok:load<=limit,load,limit,engine,enginePower:m.power,engineMass:m.mass};
}
export function switchEngine(state,engine) {
  if(!has(ENGINE_TYPES,engine)||engine===(state.equipped.engine??'stock')||!loadoutStatus(state,{engine}).ok)return state
  return evolve(state,{equipped:{...state.equipped,engine}})
}
export const TRAITS = Object.freeze({
  driftwood: {label:'浮き木', bonus:'浅瀬で失速しにくい', shallow:1.18},
  feather:   {label:'抜け羽', bonus:'装甲の重さ −2', relief:2},
  grain:     {label:'砂目', bonus:'砂地の足取りが軽い', sand:1.13},
  stubborn:  {label:'粘り腰', bonus:'耐久 +7', hp:7},
  corner:    {label:'猫足', bonus:'曲がりやすさ +9%', turn:1.09}
})
for (const recipe of Object.values(RECIPES)) { Object.freeze(recipe.cost); Object.freeze(recipe) }
for (const chassis of Object.values(CHASSIS)) { Object.freeze(chassis.terrain); Object.freeze(chassis) }
for (const trait of Object.values(TRAITS)) Object.freeze(trait)
const TRAIT_KEYS = Object.keys(TRAITS)
const UINT32 = 0xffffffff
const natural = (n, max=Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && n>=0 && n<=max
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v)

const rounded = n => Math.round(n*1000)/1000

const sum = arr => arr.reduce((a,b)=>a+b,0)
const validGrade = n => natural(n,3) && n>0
const all = fn => Object.fromEntries(MATERIAL_KEYS.map(k=>[k,fn(k)]))
const has = (obj,key) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(obj,key)
const receipt = id => typeof id === 'string' && id.length<=256 && id.trim().length>0
const fail = (state, reason) => ({ok:false, state, reason})
function mix(n) {
  n = Math.imul(n^(n>>>16),0x7feb352d)
  n = Math.imul(n^(n>>>15),0x846ca68b)
  return (n^(n>>>16))>>>0
}
function hash(s) {
  let n=2166136261
  for (let i=0; i<s.length; i++) n=Math.imul(n^s.charCodeAt(i),16777619)
  return mix(n)
}
const evolve = (s,fields) => ({...s,...fields,revision:s.revision+1})

export function createWorkshop(seed=20261215) {
  if (!natural(seed,UINT32)) throw RangeError('Workshop seed must be uint32')
  return {version:2, seed, revision:0, returns:0, receipts:[], lastDelivery:null,
    inventory:all(()=>0), grades:all(()=>[0,0,0]), garage:['cart'],
    equipped:{chassis:'cart',armor:'bare'}, parts:[], ribbon:false}
}

// Deposit once, with a stable ID chosen by the field. The caller owns the cargo
// until persistence succeeds. Unknown IDs/corrupt batches are refused atomically.
// quality: optional 1..3, or {scrap:1,shell:3,...}; omitted => seeded per batch.
export function receiveLoot(state,batch) {
  if (!object(batch) || !receipt(batch.id) || state.receipts.includes(batch.id)) return state
  const {id,quality,chassis}=batch
  if (chassis!=null && chassis!=='skiff') return state
  const raw = batch.materials === undefined ? {} : batch.materials
  if (!object(raw) || Object.keys(raw).some(k=>!has(MATERIALS,k)||!natural(raw[k],9999))) return state
  if (quality!==undefined && !validGrade(quality) &&
      (!object(quality)||Object.keys(quality).some(k=>!has(MATERIALS,k)||!validGrade(quality[k])))) return state
  const materials=all(k=>has(raw,k)?raw[k]:0)
  const found = chassis==='skiff' && !state.garage.includes('skiff')
  if (!found && !MATERIAL_KEYS.some(k=>materials[k])) return state
  const inventory=all(k=>state.inventory[k]+materials[k])
  if (MATERIAL_KEYS.some(k=>!natural(inventory[k]))) return state
  const incoming=all(k=>!materials[k]?0:validGrade(quality)?quality:quality&&has(quality,k)?quality[k]:1+mix(state.seed^hash(id+':'+k))%3)
  const grades=all(k=>state.grades[k].map((n,i)=>n+(i+1===incoming[k]?materials[k]:0)))
  return extendCrew(state,evolve(state,{
    receipts:[...state.receipts,id], returns:state.returns+1,
    inventory, grades, garage:found?['cart','skiff']:state.garage,
    lastDelivery:{id,materials,quality:incoming,chassis:found?'skiff':null}
  }))
}

// A full cycle is 3.6 seconds. Players can wait as many cycles as they wish.
const heatHalf=1800
const heatPhase=ms=>Math.max(0,Number.isFinite(ms)?ms:0)%(heatHalf*2)
export function heatPosition(ms) {
  return 1-Math.abs(heatHalf-heatPhase(ms))/heatHalf
}
export function heatDirection(ms) {
  return heatPhase(ms)<heatHalf?1:-1
}
export function hitPoints(position) {
  if (!Number.isFinite(position)||position<0||position>1) return null
  const offset=Math.abs(position-.5)
  return offset<=.090001?20:offset<=.220001?15:offset<=.340001?9:4
}
export function heatingScore(hits) {
  return Array.isArray(hits) && hits.length===3 && [0,1,2].every(i=>hitPoints(hits[i])!=null)
    ?40+sum(hits.map(hitPoints)):null
}

export function planCraft(state,opts={}) {
  if (!object(opts)) return {ok:false,reason:'仕様を選び直して。'}
  const {recipe,quality='high',coil=false}=opts
  if (!has(RECIPES,recipe)||!['high','low'].includes(quality)||typeof coil!=='boolean') return {ok:false,reason:'仕様を選び直して。'}
  const blueprint=RECIPES[recipe]
  const cost=all(k=>k==='coil'?Number(coil):blueprint.cost[k]||0)
  const missing=MATERIAL_KEYS.filter(k=>cost[k]>state.inventory[k])
  if (missing.length) return {ok:false,cost,reason:missing.map(k=>MATERIALS[k]+'があと'+(cost[k]-state.inventory[k])+'個').join('、')}
  const source=all(k=>{
    const chosen=[]
    for (const grade of quality==='high'?[3,2,1]:[1,2,3]) {
      const take=Math.min(state.grades[k][grade-1],cost[k]-chosen.length)
      for(let i=0; i<take; i++) chosen.push(grade)
    }
    return chosen
  })
  const material=Object.values(source).flat()
  const grade=rounded(sum(material)/material.length)
  const serial=state.parts.length+1
  const seed=mix(state.seed^Math.imul(serial,0x9e3779b9))
  return {ok:true,cost,grade,source,recipe,coil,seed,serial,revision:state.revision}
}

function makePart(plan,hits=null) {
  const {recipe,seed,source,grade,serial,coil}=plan
  const data=RECIPES[recipe], trait=TRAIT_KEYS[seed%TRAIT_KEYS.length]
  const score=hits===null?70:heatingScore(hits)
  const factors={
    material:rounded(1+(grade-1)*.15),
    workmanship:rounded(.62+score*.005),
    luck:rounded(.94+(mix(seed^0x5bd1e995)%121)/1000)
  }
  const hp=Math.round(data.base*factors.material*factors.workmanship*factors.luck)+(TRAITS[trait].hp||0)
  return {id:'arm-'+serial,serial,recipe,source,grade,seed,coil,trait,score,
    hits:hits===null?null:[...hits],factors,hp,mass:Math.max(1,data.mass-(TRAITS[trait].relief||0))}
}

// No change on failure, no automatic replacement on success.
// Pass the revision captured at plan time to prevent stale / double confirmation.
export function forge(state,opts={}) {
  if (!object(opts)) return fail(state,'仕様を選び直して。')
  if (opts.revision!==undefined && opts.revision!==state.revision) return fail(state,'手持ちが変わったよ。もう一度選んで。')
  const plan=planCraft(state,opts)
  if (!plan.ok) return fail(state,plan.reason)
  const manual=opts.mode!=='auto'
  if ((opts.mode!==undefined && !['manual','auto'].includes(opts.mode)) || (manual && heatingScore(opts.hits)===null))
    return fail(state,'熱合わせは3回。やり直しても素材は減らないよ。')
  const part=makePart(plan,manual?opts.hits:null)
  const inventory=all(k=>state.inventory[k]-plan.cost[k])
  const grades=all(k=>state.grades[k].map((n,i)=>n-plan.source[k].filter(g=>g===i+1).length))
  const next=evolve(state,{inventory,grades,parts:[...state.parts,part]})
  return {ok:true,state:next,part,profile:rideProfile(equip(next,part.id))}
}
export function equip(state,id) {
  if (id===state.equipped.armor || (id!=='bare'&&!state.parts.some(a=>a.id===id))||!loadoutStatus(state,{armor:id}).ok) return state
  return evolve(state,{equipped:{...state.equipped,armor:id}})
}
export function switchChassis(state,id) {
  if (!state.garage.includes(id) || state.equipped.chassis===id||!loadoutStatus(state,{chassis:id}).ok) return state
  return evolve(state,{equipped:{...state.equipped,chassis:id}})
}
export function tieRibbon(state,on) {
  if (typeof on!=='boolean'||state.ribbon===on) return state
  return evolve(state,{ribbon:on})
}

// All movement fields are multipliers. Field physics applies its own ground drag.
// Example: fieldSpeed = base * playerInput * profile.speed * terrainDrag * profile.terrain.shallow
export function rideProfile(state) {
  const {chassis,armor:id}=state.equipped
  const base=CHASSIS[chassis], part=state.parts.find(p=>p.id===id)
  const armor=part?.recipe||'bare', trait=part?.trait||null, perk=TRAITS[trait]||{}
  const spec=loadoutStatus(state), eng=ENGINE_TYPES[spec.engine];
  const mass=spec.load, overload=Math.max(0,mass-base.capacity);
  const grunt=spec.enginePower/100;
  const torqueLoss=overload*(spec.engine==='stock'?1:1/Math.sqrt(grunt));
  const drag=mass/base.capacity
  const maxHp=base.maxHp+(part?.hp||0)
  return {
    chassis,armor,armorId:id,trait,color:RECIPES[armor]?.color||'#907053',ribbon:state.ribbon,
    maxHp,hpMult:rounded(maxHp/100),coil:!!part?.coil,mass,capacity:base.capacity,overload,
    payloadLimit:spec.limit,engine:spec.engine,enginePower:spec.enginePower,engineMass:spec.engineMass,
    wheels:base.wheels,bodyWidth:base.bodyWidth,impactMass:base.hullMass+mass,
    front:has(FRONT_KITS,state.equipped.front)?state.equipped.front:'none',
    speed:rounded(base.speed*eng.speed*(1-.055*drag-.026*torqueLoss)),
    accel:rounded(base.accel*eng.accel*(1-.095*drag-.04*torqueLoss)),
    turn:rounded(base.turn*(1-.075*drag-.023*overload)*(perk.turn||1)*(part?.coil?1.08:1)),
    terrain:Object.fromEntries(Object.entries(base.terrain).map(([k,v])=>[k,rounded(v*(perk[k]||1)*(eng.terrain[k]||1))]))
  }
}

const complete = (obj,fn) => object(obj) && Object.keys(obj).length===MATERIAL_KEYS.length && MATERIAL_KEYS.every(k=>has(obj,k)&&fn(obj[k],k))
function same(a,b) {
  if (a===b) return true
  if (Array.isArray(a)) return Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>same(v,b[i]))
  return object(a) && object(b) && Object.keys(a).length===Object.keys(b).length &&
    Object.keys(a).every(k=>has(b,k)&&same(a[k],b[k]))
}
function validPart(part,serial,seed) {
  if (!object(part) || part.serial!==serial || !has(RECIPES,part.recipe) || typeof part.coil!=='boolean') return false
  const {recipe,coil,source,hits}=part
  if (hits!==null && heatingScore(hits)===null) return false
  if (!complete(source,(arr,k)=>Array.isArray(arr)&&arr.length===(k==='coil'?Number(coil):RECIPES[recipe].cost[k]||0)&&arr.every(validGrade))) return false
  const values=Object.values(source).flat(),grade=rounded(sum(values)/values.length)
  const expected=makePart({recipe,coil,source,grade,serial,seed:mix(seed^Math.imul(serial,0x9e3779b9))},hits)
  return same(part,expected)
}
export function validWorkshop(s) {
  if (!object(s) || s.version!==2 || !natural(s.seed,UINT32) || !natural(s.revision) || !natural(s.returns) || typeof s.ribbon!=='boolean' || !validMainPractice(s.mainPractice)) return false
  if (!Array.isArray(s.receipts) || s.receipts.length!==s.returns || !s.receipts.every(receipt) || new Set(s.receipts).size!==s.returns) return false
  if (!complete(s.inventory,n=>natural(n)) || !complete(s.grades,(arr,k)=>Array.isArray(arr)&&arr.length===3&&arr.every(n=>natural(n))&&sum(arr)===s.inventory[k])) return false
  if ((!same(s.garage,['cart']) && !same(s.garage,['cart','skiff']))||!validCrew(s)) return false
  if (!object(s.equipped) || !s.garage.includes(s.equipped.chassis)) return false
  if (!Array.isArray(s.parts)||s.revision<s.parts.length+s.returns||!s.parts.every((p,i)=>validPart(p,i+1,s.seed))) return false
  if (s.equipped.armor!=='bare'&&!s.parts.some(p=>s.equipped.armor===p.id)) return false
  if(s.equipped.front!==undefined&&!has(FRONT_KITS,s.equipped.front))return false;
  if(s.equipped.engine!==undefined&&(!has(ENGINE_TYPES,s.equipped.engine)||!loadoutStatus(s).ok))return false
  const d=s.lastDelivery
  if (!s.returns) return d===null && !s.parts.length && s.garage.length===1 && !sum(Object.values(s.inventory))
  return object(d) && d.id===s.receipts[s.returns-1] && (d.chassis===null || (d.chassis==='skiff'&&s.garage.includes('skiff'))) &&
    complete(d.materials,n=>natural(n,9999)) && complete(d.quality,(g,k)=>d.materials[k]?validGrade(g):g===0) &&
    (!!d.chassis || !!sum(Object.values(d.materials)))
}

// Version + structural replay protects against bad values; checksum catches a torn write.
// A last known-good slot is retained. Not an anti-cheat mechanism.
export function encodeWorkshop(state) {
  if (!validWorkshop(state)) throw TypeError('Invalid workshop state')
  const body=JSON.stringify(state)
  return JSON.stringify({format:2,checksum:hash(body),body})
}
export function decodeWorkshop(raw) {
  try {
    const envelope=JSON.parse(raw)
    if (envelope.format!==2 || typeof envelope.body!=='string' || hash(envelope.body)!==envelope.checksum) return null
    const state=JSON.parse(envelope.body)
    return validWorkshop(state)?state:null
  } catch { return null }
}
// An empty installation may save normally. Existing unreadable slots must NOT
// be mistaken for a first launch, even when the player simply closes the shop.
function readSlot(storage,key) {
  let raw
  try { raw=storage.getItem(key) } catch { return {blocked:true} }
  if (raw==null) return {empty:true}
  const state=decodeWorkshop(raw)
  if (state) return {state,raw}
  // Do not replace an unsupported envelope with an older backup on downgrade.
  try {
    const format=JSON.parse(raw)?.format
    if (format!=null && format!==2) return {blocked:true}
  } catch { /* torn JSON: allow recovery if the other slot is valid */ }
  return {}
}
// Per-tab write guard. The browser's Storage interface is not transactional;
// this catches drift since our last observed write, not simultaneous races.
export function guardWorkshopStorage(storage,key=DEFAULT_KEY) {
  const watched=[key,key+'.bak']
  let expected=null,conflict=false
  try { expected=watched.map(k=>storage.getItem(k)) } catch {}
  const check=()=>{
    if(conflict||!expected)return false
    try { if(watched.some((k,i)=>storage.getItem(k)!==expected[i]))conflict=true }
    catch { return false }
    return !conflict
  }
  function mutate(k,value,write) {
    if(!check())throw Error('Workshop storage no longer matches this tab')
    write()
    const i=watched.indexOf(k)
    if(i<0)return
    const actual=storage.getItem(k)
    if(actual===value)expected[i]=value
    else if(actual!==expected[i])conflict=true
  }
  return {
    get conflict(){return conflict},
    watches:k=>k===null||watched.includes(k),
    check,
    storage:{
      getItem:k=>storage.getItem(k),
      setItem(k,v){const value=String(v);mutate(k,value,()=>storage.setItem(k,value))},
      removeItem(k){mutate(k,null,()=>storage.removeItem(k))}
    }
  }
}
export function readWorkshopSlots(storage,key=DEFAULT_KEY) {
  const primary=readSlot(storage,key)
  if (primary.state) return {source:'primary',state:primary.state,raw:primary.raw,protected:false}
  const backup=readSlot(storage,key+'.bak')
  if (backup.state) return {source:'backup',state:backup.state,protected:!!primary.blocked}
  const empty=!!(primary.empty && backup.empty)
  return {source:empty?'empty':'unreadable',state:null,protected:!empty}
}
export function loadWorkshop(storage,key=DEFAULT_KEY) {
  return readWorkshopSlots(storage,key).state
}
export function saveWorkshopStatus(storage,state,key=DEFAULT_KEY) {
  const noWrite={ok:false,backup:'unchanged'}
  try {
    const raw=encodeWorkshop(state), slots=readWorkshopSlots(storage,key)
    if (slots.protected) return noWrite
    const old=slots.raw
    if (old===raw) return {ok:true,backup:'unchanged'}
    // If the primary does not take, do not consume the previous backup.
    // These are two Web Storage writes, not a cross-tab transaction.
    storage.setItem(key,raw)
    if (storage.getItem(key)!==raw) return noWrite
    if (slots.source==='primary') {
      try {
        storage.setItem(key+'.bak',old)
        return {ok:true,backup:storage.getItem(key+'.bak')===old?'updated':'stale'}
      } catch { return {ok:true,backup:'stale'} }
    }
    // No former, valid primary: retain the existing recovery slot exactly.
    return {ok:true,backup:'unchanged'}
  } catch { return noWrite }
}
export function saveWorkshop(storage,state,key=DEFAULT_KEY) {
  return saveWorkshopStatus(storage,state,key).ok
}
