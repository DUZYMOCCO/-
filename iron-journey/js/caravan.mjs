import {advance} from './guild.mjs?v=5'
import {note} from './company.mjs?v=5'
export const goods=['湖塩','琥珀','雪水晶','花蜜','黒曜石','海絹']
export const towns=['水門市','麦の市','峠の駅','花の市','城門市','港の市']
export const traders=['ロッカ','ミモザ','ゼノ','サラ','イーリ','ハンス']
export const price=[18,30,40,20,50,36]
export const demand=[2,5,3,0,1,1]
export const value=(from,to)=>Math.round(price[from]*(from===to?.75:demand[from]===to?2:1.2))
export function market(s){
 return s.phase==='野営'&&!s.fled
}
export function arrive(s){
 s.cargo??=[]
 s.visited??={}
 s.visited[s.land]=(s.visited[s.land]||0)+1
 s.trader=(s.day+2*s.land)%traders.length
 s.traded=false
}
export function trade(s,op){
 if(!market(s)||!s.cargo)return false
 if(op==='buy'){
  const bill=price[s.land]
  if(s.cargo.length>=5||s.gold<bill)return false
  s.gold-=bill;s.cargo.push(s.land)
 }else if(op==='sell'){
  const items=s.cargo.filter(i=>i!==s.land)
  if(!items.length)return false
  const revenue=items.reduce((sum,i)=>sum+value(i,s.land),0)
  s.gold+=revenue;advance(s,"sell",items.length);s.cargo=s.cargo.filter(i=>i===s.land)
  note(s,towns[s.land]+'で特産品を'+items.length+'箱売った。売上 '+revenue+'G。')
 }else if(op==='herb'){
  if(s.gold<38||s.herbs>=5)return false
  s.gold-=38;s.herbs++
 }else if(op==='feast'){
  if(s.gold<50||s.traded)return false
  s.gold-=50;s.traded=true;s.meal=true
  note(s,'焼きたてのパンと温かいシチュー。明日は全員が最初の一撃を半減。')
 }else return false
 return true
}
export function offers(s,btn,panel,lands){
 const available=market(s)&&s.cargo
 const bundle=s.cargo||[]
 const label=(op,text,ok)=>available&&ok?btn('trade-'+op,text,null,text):'<button disabled>'+text+'</button>'
 const imported=bundle.filter(i=>i!==s.land)
 const total=imported.reduce((n,i)=>n+value(i,s.land),0)
 panel(towns[s.land]+'　'+s.gold+' G',
  '<p>'+(available?'行商人 '+traders[s.trader]+' の店':'無事に目的地に着くと、次の朝まで取引できます。')+'</p>'+
  label('herb','秘薬　38G',s.herbs<5&&s.gold>=38)+label('feast','ごちそう　50G',!s.traded&&s.gold>=50)+
  '<p>秘薬 '+s.herbs+' / 5　ごちそうで翌日の初撃を１人ずつ半減。</p>'+
  '<h3>交易品　'+bundle.length+' / 5 箱</h3>'+
  label('buy',goods[s.land]+'　'+price[s.land]+'G',bundle.length<5&&s.gold>=price[s.land])+
  label('sell','他地域の品を売る　'+total+'G',total>0)+
  '<p>'+goods[s.land]+'を'+lands[demand[s.land]][0]+'へ運ぶと、１箱 '+2*price[s.land]+'G。ほかの地域でも２割高く売れます。</p>'+
  goods.map((g,i)=>bundle.includes(i)?'<p>'+g+' ×'+bundle.filter(n=>n===i).length+'　高値 '+lands[demand[i]][0]+'</p>':'').join('')+
  btn('route','旅先へ',null,'明日の旅先'))
}
