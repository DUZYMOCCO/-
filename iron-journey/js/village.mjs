import {drawName,usedNames,ensureNames} from './names.mjs?v=4'
import {note,enroll,train} from './company.mjs?v=5'
export const capacity=48
export const facilities=['段々畑','薬草園','練兵所']
export const buildCost=n=>120+100*n
export const fee=a=>[60,100,180,320,600][a.talent]+(a.level-1)*15
function volunteer(seed,day,job,talent,used){
 return enroll({name:drawName(used),job,talent,
 trait:(seed*7+Math.floor(seed/5))%5,hp:100,x:0,z:0,cd:0,level:1,xp:0,kills:0,rescues:0,bonds:{},log:[],face:0},day)
}
function sign(s,p){
 p.i=29+(++s.serial);p.joined=s.day;s.reserve.push(p)
}
export function fieldLimit(s){
 if(s.free)return s.visits?6:4
 if(!s.beginnings)return 30
 return Math.min(30,4+2*Math.min(2,s.visits)+3*Math.max(0,s.visits-2))
}
export function prepareVillage(s){
 ensureNames(s)
 if(s.village)return
 s.reserve=[]
 s.village={level:[0,0,0],plans:[],harvest:0,herb:0,board:[],day:0,auto:true}
 const used=usedNames(s)
 if(!s.free)for(const [n,job] of [1,2,3].entries())sign(s,volunteer(n,s.day,job,n===0?2:1,used))
 candidates(s)
}
export function candidates(s){
 const v=s.village
 if(v.day!==s.day){
  v.day=s.day
  const used=usedNames(s)
  v.board=Array.from({length:5},(_,i)=>{
   const seed=3+(s.day-1)*5+i
   const score=(seed*43+s.day*17+s.land*11)%100
   const talent=i===0?0:score<47?1:score<82?2:score<96?3:4
   const p=volunteer(seed,s.day,1+(s.day+i-1)%5,talent,used)
   p.level=1+Math.min(4,Math.floor(s.day/8),seed%5)
   return p
  })
 }
 return v.board
}
export function invite(s,n){
 if(!s.free||!s.visits)return false
 const a=candidates(s)[n]
 if(!a||s.gold<fee(a)||s.reserve.length>=capacity)return false
 sign(s,a);s.gold-=fee(a);s.village.board[n]=null
 const ready=schedule(s,a.i,-1)
 note(s,a.name+(ready?'と酒場で出会い、翌朝から一緒に旅をする約束をした。':'が酒場で出発を待っている。'),a)
 return true
}
export function enlist(s){
 if(!s.free||s.visits<3)return false
 s.free=false;s.enlisted=s.day;s.village.auto=true
 const hero=s.party.find(p=>p.job===0)
 note(s,hero.name+'が本陣の誘いを受けた。旅の仲間とともに軍旗を掲げた。',hero)
 return true
}
export function hire(s,n){
 if(s.free)return false
 const board=candidates(s),a=board[n]
 if(!a||s.reserve.length>=capacity||s.gold<fee(a))return false
 s.gold-=fee(a);sign(s,a);board[n]=null
 note(s,a.name+'が川辺の農村で旅団に加わった。',a)
 return true
}
export function build(s,i){
 const level=s.village.level,n=level[i]
 if(!Number.isInteger(n)||n>=3||s.gold<buildCost(n))return false
 s.gold-=buildCost(n);level[i]++
 note(s,'川辺の農村の'+facilities[i]+'が Lv.'+level[i]+' になった。')
 return true
}
export function schedule(s,incoming,outgoing){
 const plans=s.village.plans
 const a=s.reserve.find(p=>p.i===incoming),b=s.party.find(p=>p.i===outgoing)
 const vacancy=outgoing===-1&&s.party.length+plans.filter(q=>q.outgoing===-1).length<fieldLimit(s)
 if(!a||(!vacancy&&(!b||b.job===0||b.hp<=0))||plans.some(q=>q.incoming===incoming||(!vacancy&&q.outgoing===outgoing)))return false
 plans.push({incoming,outgoing})
 return true
}
export function income(s){
 const v=s.village
 if(s.free)return {gross:0,wages:0,net:0}
 const gross=s.reserve.length*(3+v.level[0])
 const wages=s.reserve.reduce((sum,p)=>sum+1+Math.min(2,Math.floor(p.level/5))+p.rank,0)
 return {gross,wages,net:Math.max(0,gross-wages)}
}
export function dawn(s){
 const v=s.village
 const {net}=income(s)
 s.gold+=net;v.harvest=net
 v.herb+=v.level[1]
 if(v.herb>=3&&s.herbs<5){s.herbs++;v.herb-=3}
 v.herb=Math.min(3,v.herb)
 for(const p of s.reserve){
  p.hp=100
  if(v.level[2]){
   train(p,p.job===1?2:p.job===2?1:0,v.level[2])
   p.xp+=v.level[2]
   if(p.xp>=10){p.level++;p.xp-=10}
  }
 }
 for(const {incoming,outgoing} of v.plans){
  const i=s.reserve.findIndex(p=>p.i===incoming),j=s.party.findIndex(p=>p.i===outgoing)
  if(i<0)continue
  const a=s.reserve[i],b=s.party[j]
  if(b?.job===0){note(s,b.name+'が旗を継いだため、交代を見送った。',b);continue}
  if(!b&&s.party.length>=fieldLimit(s))continue
  s.reserve.splice(i,1)
  if(b){
   if(s.ward===outgoing)s.ward=-1
   s.reserve.push(b);s.party[j]=a
   note(s,b.name+(s.free?'が酒場に戻り、':'が農村に戻り、')+a.name+'が遠征に出た。',a,b)
  }else{
   s.party.push(a);note(s,a.name+'が遠征隊の空席に加わった。',a)
  }
 }
 v.plans=[]
 candidates(s)
}
