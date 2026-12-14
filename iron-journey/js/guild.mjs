import {note} from './company.mjs?v=5'

export function guild(s){
 return s.guild??={done:0,active:null,history:[],cleared:[]}
}
export function board(s){
 const g=guild(s)
 const rank=Math.min(5,Math.floor(g.done/3))
 const target=[0,1,2,3,5][(s.day+1)%5]
 return [
  {type:'kill',title:'街道の魔物を討伐',need:10+rank*2,gold:180+rank*25},
  {type:'save',title:'戦場の救護活動',need:3+rank,gold:150+rank*30},
  {type:'arrive',title:'調査隊の護衛',need:1,gold:120+rank*25,land:target},
  {type:'sell',title:'交易路の再開',need:3+rank,gold:165+rank*30},
  ...(s.won?[{type:'wolf',title:'群狼の討伐',need:5,gold:220},{type:'giant',title:'巨獣の討伐',need:2,gold:320}]:[])
 ]
}
export function accept(s,type){
 const g=guild(s),offer=board(s).find(a=>a.type===type)
 if(g.active||!offer||g.cleared.includes(s.day+'-'+type))return false
 g.active={...offer,progress:0,start:s.day}
 note(s,'ギルド依頼「'+offer.title+'」を引き受けた。')
 return true
}
export function advance(s,kind,amount=1,p=null){
 const g=s.guild,c=g?.active
 if(!c||c.type!==kind||(kind==='arrive'&&s.land!==c.land))return
 c.progress+=amount
 if(c.progress<c.need)return
 s.gold+=c.gold;g.done++;g.active=null
 g.cleared=g.cleared.filter(key=>key.startsWith(s.day+'-'))
 g.cleared.push(s.day+'-'+kind)
 const text='依頼達成「'+c.title+'」 '+c.gold+'G'+(p?'　功労者 '+p.name:'')
 g.history.unshift(s.day+'日目　'+text);g.history.length=Math.min(8,g.history.length)
 note(s,text,...(p?[p]:[]))
}
export function guildPanel(s,btn,panel,lands){
 const g=guild(s),a=g.active
 const task=c=>'<h3>'+c.title+'　'+c.gold+'G</h3><p>'+
  (c.type==='arrive'?lands[c.land][0]+'に撤退せず到着':
   ({kill:'魔物を倒す',save:'仲間が負傷者を救助',sell:'特産品を他の地域で売る',wolf:'群狼を倒す',giant:'巨獣を倒す'})[c.type]+'　'+(c.progress||0)+' / '+c.need)+'</p>'
 panel('冒険者ギルド','<em>等級 '+(1+Math.min(5,Math.floor(g.done/3)))+'　達成 '+g.done+'件　軍資金 '+s.gold+'G</em>'+
  (a?task(a)+btn('guild-drop','辞退',null,'辞退して進捗を破棄'):
   '<p>受注は１件ずつ。期限はなく、達成時に報酬を受け取ります。</p>'+
   board(s).filter(c=>!g.cleared.includes(s.day+'-'+c.type)).map(c=>task(c)+btn('guild-job:'+c.type,'受注',null,'引き受ける')).join(''))+
  btn('route','明日の旅先',null,'明日の旅先')+
  g.history.map(line=>'<p>'+line+'</p>').join(''))
}
