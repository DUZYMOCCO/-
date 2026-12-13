import {note,awaken,train} from './company.mjs?v=2'

// Their circuits advance every dawn, including on days the company retreats.
const routes=[[0,3,2,1,5],[2,1,5,0,3],[5,2,0,3,1]]
const banners=[0x05aac3,0xd26486,0xe6a028]
export function wanderers(s){
 s.others??=['水鳥の旅団','紅薔薇隊','金灯の一行'].map((name,i)=>({name,i,leader:['オスカー','アネット','シグ'][i],visits:0,favor:0,aid:0,diary:[]}))
 for(const a of s.others){
  if(a.day===s.day)continue
  const path=routes[a.i]
  a.day=s.day;a.land=path[(s.day-1)%5];a.next=path[s.day%5]
  a.met=false;a.accepted=false;a.paid=false
 }
 return s.others.find(a=>a.land===s.land)
}
function record(s,g,line,friend){
 g.diary.unshift(s.day+'日目　'+line);g.diary.length=Math.min(6,g.diary.length)
 note(s,line,...(friend?[friend]:[]))
}
export function canOffer(s,g){
 return !!g&&g.met&&!g.accepted&&s.phase==='行軍'&&s.d<42&&s.herbs>0
}
export function offer(s){
 const g=wanderers(s)
 if(!canOffer(s,g))return false
 s.herbs--;g.accepted=true;g.favor++;g.last=s.party.find(p=>p.job===1&&p.hp>0)?.i??s.party[0].i
 const friend=s.party.find(p=>p.i===g.last)
 train(friend,2,4)
 record(s,g,friend.name+'が秘薬を分け、'+g.name+'の負傷者を救った。',friend)
 return true
}
export function encounter(s,down){
 const g=wanderers(s)
 if(!g)return
 if(!g.met&&s.d>17&&s.d<42&&s.phase==='行軍'){
  g.met=true;g.visits++
  const friend=s.party.find(a=>a.i===g.last)
  record(s,g,(friend?friend.name+'に手を振る':'街道に')+g.name+'。負傷者がいるようだ。',friend)
 }
 if(!g.met||!g.favor||g.paid||!down.length||s.phase!=='交戦')return
 const a=down.find(p=>p.i===g.last)||down.reduce((p,q)=>p.bleed<q.bleed?p:q)
 g.paid=true;g.aid++;g.favor--
 a.hp=58;a.care=0;a.bleed=0;a.flash=.38
 awaken(s,a)
 record(s,g,g.name+'の'+g.leader+'が恩を返し、'+a.name+'を救った。',a)
}
export function guests(s,road){
 const g=s.others?.find(a=>a.land===s.land)
 if(!g||s.d<5||s.d>76||s.fled)return []
 const joining=g.accepted||g.favor||g.paid
 const d=joining?Math.max(27,s.d-2):27
 if(!joining&&s.d>53)return []
 return [2,1,3,4].map((job,j)=>{
  const z=-d+j*1.54
  return {job,i:100+j,x:road(-z)+3.03+.2*Math.sin(j+2*s.time),z,face:joining?-.46:-Math.PI*.58,
   hp:!joining&&j===3?0:100,guest:banners[g.i],walk:joining&&d>27&&s.phase==='行軍'?1:0}
 })
}
export function directory(s,lands,btn,panel){
 wanderers(s)
 panel('街道の旅仲間',btn('route','旅先',null,'旅先へ')+
  '<p>同じ街道で秘薬を分けると、その一行が戦闘中に１人を救ってくれます。出番がなければ再会まで持ち越します。</p>'+
  s.others.map(g=>'<h3>'+g.name+'　'+g.leader+'</h3><p>'+lands[g.land][0]+' → 明日 '+lands[g.next][0]+'<br>出会い '+g.visits+'　恩返し '+g.aid+'　残り '+g.favor+'</p>'+g.diary.map(l=>'<p>'+l+'</p>').join('')).join(''))
}
