import {lands,nextLand} from './travel.mjs?v=6'
export const prologue=`<p>魔王の軍勢が街道をふさぎ、湖のほとりの村に、春になっても薬が届きません。</p>
<p>夜明けに集まったのは、三十人の旅団。<strong>まずは湖畔の村へ薬を届けよう。</strong>いつか魔王を倒し、誰もが旅のできる道を取り戻すために。</p>`
export function purpose(s){
 const camp=s.phase==='野営'
 const obtained=s.relics||[]
 const remaining=lands.findIndex((_,i)=>!obtained.some(r=>r.land===i)&&i!==4&&i!==s.land)
 const mission=lands[s.land][1]
 const today=s.fled?'撤退した仲間と傷を癒やす':camp?'無事に到着　'+mission+'（達成）':
  s.land===4&&s.won?'要塞を抜けて野営地へ':mission
 const tomorrow=nextLand(s)
 const goal=!s.won?'魔王を倒し、街道に旅人を取り戻す':obtained.length<6?'旅の記念品を集める　'+obtained.length+' / 6':'旅の記念品がそろった。次の旅はあなたが決めよう。'
 const hint=!s.won?(s.land===4?'仲間を守りながら、要塞での決戦に臨もう。':s.day<3?'３日目から、翌日の旅先に「暮影の要塞」を選べます。それまでの旅で仲間を育てましょう。':'「旅先」で暮影の要塞を選ぶと翌日に決戦です。準備ができるまで、ほかの土地を巡れます。'):
  remaining>=0?'記念品を探しに、次は「'+lands[remaining][0]+'」に立ち寄ってみましょう。':'村の仲間を育てたり、ギルドの依頼を受けたり。魔王のいない世界でも旅は続きます。'
 return {today,tomorrow,goal,hint}
}
