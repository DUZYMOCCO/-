import {lands,nextLand} from './travel.mjs?v=8'
export const prologue=`<p>魔王の軍勢が街道をふさぎ、湖のほとりの村に、春になっても薬が届きません。</p>
<p>夜明けに集まったのは、三十人の旅団。<strong>まずは湖畔の村へ薬を届けよう。</strong>いつか魔王を倒し、誰もが旅のできる道を取り戻すために。</p>`
export function openingText(s){
 return s.beginnings?'<p>「うちのミオを見ませんでしたか。赤いリボンを結んでいるんです」</p><p>朝霧のなか、母親の声に足を止めたのは、'+(s.free||s.enlisted?'旅人の'+s.beginnings.founder+'と三人の仲間でした。':'四人の兵士でした。')+'<strong>湖畔でミオを捜し、お母さんのもとへ送り届けよう。</strong></p>':prologue
}
export function purpose(s){
 const camp=s.phase==='野営'
 const obtained=s.relics||[]
 const remaining=lands.findIndex((_,i)=>!obtained.some(r=>r.land===i)&&i!==4&&i!==s.land)
 const mission=lands[s.land][1]
 const today=s.fled?'撤退した仲間と傷を癒やす':camp?'無事に到着　'+mission+'（達成）':
  s.land===4&&s.won?'要塞を抜けて野営地へ':mission
 const tomorrow=nextLand(s)
 if(s.beginnings&&s.visits<6){
  if(s.day===1)return {today:({search:'迷子のミオを捜す',trail:'赤いリボンの先を捜す',found:'ミオを見つけた！',escort:'ミオを村へ送り届ける',home:'お母さんのもとへ',done:'ミオは無事に家族のもとへ'})[s.beginnings.stage],tomorrow,goal:'湖畔の迷子',hint:camp?'村の酒場で旅の仲間を探せます。':'赤いリボンが目印です。四人の捜索を見守りましょう。'}
  return {today,tomorrow,goal:s.visits<3?'街道で困っている人を助ける':'魔獣の焼き印の謎を追う',hint:(s.visits<3?(s.free?'酒場で仲間を誘い、街道を旅しましょう。':'依頼を果たすたびに遠征の枠が増えます。'):'離れた土地でも同じ焼き印が見つかりました。街道をたどって出どころを探ろう。')+' 倒れた仲間には早めに秘薬を。命を落とすと戻りません。'}
 }
 const goal=!s.won?'魔王を倒し、街道に旅人を取り戻す':obtained.length<6?'旅の記念品を集める　'+obtained.length+' / 6':'旅の記念品がそろった。次の旅はあなたが決めよう。'
 const hint=!s.won?(s.land===4?'仲間を守りながら、要塞での決戦に臨もう。':s.day<3?'３日目から、翌日の旅先に「暮影の要塞」を選べます。それまでの旅で仲間を育てましょう。':'「旅先」で暮影の要塞を選ぶと翌日に決戦です。準備ができるまで、ほかの土地を巡れます。'):
  remaining>=0?'記念品を探しに、次は「'+lands[remaining][0]+'」に立ち寄ってみましょう。':'村の仲間を育てたり、ギルドの依頼を受けたり。魔王のいない世界でも旅は続きます。'
 return {today,tomorrow,goal,hint}
}
