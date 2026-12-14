import {TIERS,MAX_EQUIPMENT_TIER} from './equipment-tiers.mjs?v=2'
const talents=['へっぽこ','凡庸','有望','英才','天才']
const rates=[.72,1,1.14,1.28,1.5]
export const advanced=['軍旗長','衛生長','守護騎士','狙撃手','剣豪','近衛槍兵']
export const skills=['不屈','奇跡の祈り','鉄壁','鷹の目','疾風','奮起']
export const effects=['瀕死時の被害半減','救助速度＋50%','被害を15%軽減','射程＋3','攻撃間隔を20%短縮','攻撃力＋25%']
export const kinds=['武器','防具']
export const orders=['自由行動','盾兵先行','救命優先']
export function note(s,msg,...people){
 const line=s.day+'日目　'+msg
 s.events.unshift(line);s.events.length=Math.min(90,s.events.length)
 for(const p of people){p.log.unshift(line);p.log.length=Math.min(18,p.log.length)}
}
export function enroll(a,day){
 const n=(a.i*37+11)%100
 a.talent??=n<12?0:n<65?1:n<88?2:n<97?3:4
 a.joined??=day
 a.drill??=[0,0,0]
 a.gear??=[null,null]
 a.saved??=0
 a.rank??=0
 a.skill??=-1
 return a
}
export function upgrade(s){
 if(s.schema===2)return s
 s.gold??=180;s.order??=0;s.stock??=[{type:0,tier:5},{type:1,tier:5}]
 s.legacy??=[];s.reports??=[]
 for(const a of [...s.party,...s.dead])enroll(a,1)
 s.schema=2
 return s
}
export const potential=a=>a.talent===0&&a.saved?'大器晩成':talents[a.talent]
export function train(a,slot,amount){
 const r=a.talent===0&&a.saved?1.8:rates[a.talent]
 a.drill[slot]=Math.min(1000,a.drill[slot]+amount*r)
}
export function awaken(s,p){
 p.saved++
 if(p.skill>=0)return
 p.skill=p.job
 note(s,p.name+'が死線を越えて「'+skills[p.skill]+'」を会得した。'+(p.talent===0?' 大器晩成の才が開いた。':''),p)
}
export function stats(a){
 const [weapon,armor]=a.gear
 const bonus=Math.min(12,Math.floor(Math.sqrt(a.drill[0])))
 return {
  attack:Math.round((13+Math.min(a.level,20)*2+bonus+(weapon?.tier||0)+a.rank*4)*(a.skill===5?1.25:1)),
  resist:Math.min(.56,(armor?.tier||0)*.011+Math.min(.13,Math.sqrt(a.drill[1])*.009)+(a.skill===2?.15:0)+a.rank*.04),
  aid:(a.job===1?1.55:1)*(a.skill===1?1.5:1)+Math.min(.45,Math.sqrt(a.drill[2])*.035),
  reach:a.job===3?7+(a.skill===3?3:0):a.job===1?5:a.job===5?2.05:1.55
 }
}
export function itemName(item,a){
 if(!item)return 'なし'
 const row=TIERS[item.tier-1]
 const type=item.type?'armor':a?.job===3?'bow':a?.job===5||a?.job===0?'spear':a?.job===1?'amulet':'weapon'
 return row[type]+' T'+item.tier
}
export const cost=tier=>12+6*tier
export function putAway(s,item){
 if(!item)return
 if(item.owner){s.legacy.unshift(item);return}
 s.stock.push(item)
 s.stock.sort((a,b)=>b.tier-a.tier)
 if(s.stock.length>24)s.gold+=s.stock.pop().tier*3
}
export function inherit(s,a){
 for(const item of a.gear)if(item){
  const lineage=[...(item.lineage||[])]
  if(item.from!=null&&!lineage.includes(item.from))lineage.push(item.from)
  putAway(s,{...item,owner:a.name,from:a.i,lineage})
 }
}
export function equip(s,p,index,legacy=false){
 const list=legacy?s.legacy:s.stock
 if(!(s.party.includes(p)||s.reserve?.includes(p))||p.hp<=0||!list[index])return false
 const [item]=list.splice(index,1)
 putAway(s,p.gear[item.type]);p.gear[item.type]=item
 if(item.owner)note(s,p.name+'が'+item.owner+'の形見「'+itemName(item,p)+'」を受け継いだ。',p)
 return true
}
export function forge(s,p,type){
 if(!(s.party.includes(p)||s.reserve?.includes(p))||p.hp<=0||![0,1].includes(type))return false
 const item=p.gear[type],tier=item?.tier||0
 if(tier>=MAX_EQUIPMENT_TIER||s.gold<cost(tier))return false
 s.gold-=cost(tier)
 p.gear[type]={...item,type,tier:tier+1}
 return true
}
export function promote(s,a){
 if(a.rank||a.level<3||!(s.party.includes(a)||s.reserve?.includes(a))||a.hp<=0||s.gold<80)return false
 s.gold-=80;a.rank=1
 note(s,a.name+'が'+advanced[a.job]+'に昇格した。',a)
 return true
}
export function beginBattle(s){
 s.battle={day:s.day,land:s.land,enemy:s.land===4?'魔王':s.encounter||'魔獣',members:{}}
}
export function credit(s,a,key,value=1){
 if(!s.battle)return
 const row=s.battle.members[a.i]??={id:a.i,name:a.name,damage:0,aid:0,taken:0,kills:0}
 row[key]+=value
}
export function endBattle(s,outcome){
 const b=s.battle;if(!b)return
 s.battle=null;b.outcome=outcome
 const rows=Object.values(b.members)
 b.kills=rows.reduce((n,r)=>n+r.kills,0);b.aid=rows.reduce((n,r)=>n+r.aid,0)
 b.gold=b.kills*3;b.loot=[]
 if(outcome==='勝利'){
  const bonus=[1,2,4,1,8,3][s.land]
  b.gold+=20+bonus*5
  for(let j=0;j<(s.land===4?3:1);j++){
   const item={type:(s.day+j)%2,tier:Math.min(28,bonus+Math.floor(s.day/2)+j+Math.floor(Math.random()*4))}
   b.loot.push({...item});putAway(s,item)
  }
 }
 s.gold+=b.gold
 s.reports.unshift(b);s.reports.length=Math.min(12,s.reports.length)
 const best=rows.sort((a,b)=>b.damage+70*b.aid-a.damage-70*a.aid)[0]
 const hero=s.party.find(p=>p.i===best?.id)
 const msg=outcome+'　'+b.gold+'G'+(best?'　殊勲 '+best.name:'')+(b.loot.length?'　戦利品 '+b.loot.length+'点':'')
 note(s,msg,...(hero?[hero]:[]))
}
export function formation(s){
 if(s.order!==1)return s.party
 return [...s.party].sort((a,b)=>[1,5,0,4,2,3][a.job]-[1,5,0,4,2,3][b.job])
}
