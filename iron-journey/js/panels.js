import {advanced,skills,effects,kinds,orders,potential,stats,itemName,cost,equip,forge,promote} from './company.mjs?v=3'
import {TIERS} from './equipment-tiers.mjs?v=2'

export function companyPanels(s,btn,panel,profile,roster,lands){
 const action=(key,text,enabled=true)=>enabled?btn(key,text,null,text):'<button disabled>'+text+'</button>'
 const row=(key,label,value)=>'<button class="ij-row" data-act="'+key+'">'+label+'<span>'+value+'</span></button>'
 const name=(item,a)=>item?'<b style="text-shadow:0 0 1px #372811;color:'+TIERS[item.tier-1].color+'">◆</b> '+itemName(item,a):'未装備'
 function details(a){
  const v=stats(a)
  return '<div class="ij-summary">'+
   '<div>攻撃 <b>'+v.attack+'</b></div><div>軽減 <b>'+Math.round(100*(1-(1-v.resist)*(a.job===2?.68:1)))+'%</b></div><div>救助 <b>'+(2.8/v.aid).toFixed(1)+'秒</b></div></div>'+
   '<p>'+a.joined+'日目に入隊　'+potential(a)+'　経験 '+a.xp+' / 10<br>鍛錬　攻 '+Math.floor(a.drill[0])+'　守 '+Math.floor(a.drill[1])+'　救 '+Math.floor(a.drill[2])+
   (a.skill>=0?'<br><em>死線覚醒　'+skills[a.skill]+'</em>　'+effects[a.skill]:'')+'</p>'+
   (a.day?'':row('gear:'+a.i,'装備・鍛冶',s.gold+' G'))+
   '<p>'+name(a.gear[0],a)+'<br>'+name(a.gear[1],a)+'</p>'+
   (a.rank||a.day?'':action('rank:'+a.i,advanced[a.job]+'へ昇格　Lv.3・80G',a.level>=3&&s.gold>=80&&a.hp>0)+'<p>昇格で攻撃＋4、軽減＋4ポイント</p>')
 }
 function gear(a){
  const owned=a.gear.map((item,i)=>{
   const tier=item?.tier||0
   return '<div class="ij-piece"><em>'+kinds[i]+'　'+name(item,a)+'</em>'+
    (item?.owner?'<br>'+item.owner+'の形見':'')+
    '<div>'+action('forge:'+a.i+':'+i,tier===28?'最高段階':(item?'強化':'作成')+'　'+cost(tier)+'G',a.hp>0&&tier<28&&s.gold>=cost(tier))+'</div></div>'
  }).join('')
  function list(items,legacy){
   return items.map((item,i)=>{
    const diff=item.tier-(a.gear[item.type]?.tier||0)
    const delta=diff>0?'＋'+diff:diff===0?'±0':diff
    return row((legacy?'legacy:':'equip:')+a.i+':'+i,
      '<div>'+name(item,a)+(item.owner?'<br>'+item.owner+'の形見':'')+'</div>',kinds[item.type]+' '+delta)
   }).join('')
  }
  panel(a.name+'　'+s.gold+' G',action('member-'+a.i,'人物へ')+
   '<p>武器は１段階で攻撃＋1、防具は軽減＋1.1ポイント。防具と鍛錬・覚醒・昇格の合計上限は56%。</p>'+owned+
   (a.hp<=0?'<p>救助後に装備を変更できます。</p>':
    (s.legacy.length?'<h3>受け継ぐ形見</h3>'+list(s.legacy,true):'')+
    '<h3>荷車　'+s.stock.length+' / 24</h3><p>選ぶと交換。満杯になると最低段階の品を自動売却します。形見は別に保管します。</p>'+list(s.stock,false)))
 }
 function reports(index=0){
  const b=s.reports[index]
  if(!b){panel('戦闘報告','<p>戦闘が終わると、ここに直近12戦の記録が残ります。</p>'+action('journal','日誌へ'));return}
  const lines=Object.values(b.members).sort((a,b)=>b.damage-a.damage)
  panel('戦闘報告　'+b.day+'日目',
   action('report:'+(index+1),'前の戦い',index+1<s.reports.length)+action('report:'+(index-1),'次の戦い',index>0)+action('journal','日誌へ')+
   '<p>'+lands[b.land][0]+'　'+b.enemy+'　'+b.outcome+'<br>討伐 '+b.kills+'　救助 '+b.aid+'　獲得 '+b.gold+'G<br>'+
   b.loot.map(item=>name(item)).join('<br>')+'</p>'+
   '<div class="ij-stat"><span>兵士</span><span>与ダメ</span><span>被ダメ</span><span>討伐</span><span>救助</span></div>'+
   lines.map(r=>'<button class="ij-stat" data-act="member-'+r.id+'"><span>'+r.name+'</span><span>'+Math.round(r.damage)+'</span><span>'+Math.round(r.taken)+'</span><span>'+r.kills+'</span><span>'+r.aid+'</span></button>').join(''))
 }
 function command(){
  const desc=['各自の性格に任せる','盾兵が先頭、治療師が最後尾','全員が救助に参加する']
  panel('行軍と救助',orders.map((o,i)=>row('order:'+i,(s.order===i?'◆ ':'')+o,desc[i])).join('')+
   '<p>自由行動と盾兵先行では治療師、世話好きな兵士、親友が戦闘中の救助を担当します。</p>'+action('party','旅団へ'))
 }
 function handle(k){
  const [key,n,i]=k.split(':'),a=[...s.party,...s.reserve].find(p=>p.i===+n)
  if(key==='command')command()
  if(key==='order'&&orders[+n]){s.order=+n;roster()}
  if(key==='report')reports(+n)
  if(!a)return
  if(key==='gear')gear(a)
  if(key==='forge'){forge(s,a,+i);gear(a)}
  if(key==='equip'||key==='legacy'){equip(s,a,+i,key==='legacy');gear(a)}
  if(key==='rank'){promote(s,a);profile(a.i)}
 }
 return {details,handle}
}
