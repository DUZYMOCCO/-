import {invite,enlist,fieldLimit,capacity,facilities,buildCost,fee,candidates,hire,build,schedule,income} from './village.mjs?v=8'
import {advanced,potential} from './company.mjs?v=5'

export function villagePanels(s,btn,panel,jobs,traits,visit){
 const v=s.village
 const act=(id,title,enabled=true)=>enabled?btn(id,title,null,title):'<button disabled>'+title+'</button>'
 const row=(key,title,sub)=>'<button class="ij-row" data-act="'+key+'"><b>'+title+'</b><span>'+sub+'</span></button>'
 const role=a=>a.rank?advanced[a.job]:jobs[a.job]
 const summary=a=>role(a)+'　Lv.'+a.level+'　'+potential(a)
 const planned=id=>v.plans.find(q=>q.incoming===id)
 function tavern(){
  if(!s.visits)return panel('街道の酒場','<p>ミオを送り届けたら、村の酒場に寄ってみよう。</p>')
  panel('街道の酒場　'+s.gold+' G',act('v-plan','同行と待機')+
   '<p>同行 '+s.party.length+' / 6　待機 '+s.reserve.length+'人<br>誘った仲間は翌朝に合流します。満員なら酒場で待ちます。</p>'+
   candidates(s).map((a,i)=>a?'<div><b>'+a.name+'</b><p>'+summary(a)+'　'+traits[a.trait]+'</p>'+
    act('v-invite:'+i,'誘う　'+fee(a)+'G',s.gold>=fee(a)&&s.reserve.length<capacity)+'</div>':'').join(''))
 }
 function letter(){
  const hero=s.party.find(p=>p.job===0)
  panel('本陣からの手紙','<h3>'+hero.name+' 殿</h3><p>湖畔の子を家に送り届けた日のことを、今も村の人々が話しています。街道を行く人々のため、その力を貸してはくれませんか。</p><p>入隊すると仲間を連れたまま兵士の募集と自動補充が始まります。旅人のままでも旅は続けられます。</p>'+
   act('v-enlist','仲間と入隊する')+act('later','今は旅を続ける'))
 }
 function home(){
  const {gross,wages,net}=income(s)
  panel('川辺の農村',act('v-see','村を眺める')+act('v-hire','雇用')+act('v-plan','編成')+act('v-build','開発')+act('guild','ギルド')+act('v-see:-2','追悼碑')+
   '<p>遠征 '+s.party.length+' / '+fieldLimit(s)+'　控え '+s.reserve.length+' / '+capacity+'　'+s.gold+' G<br>朝の収穫 '+gross+'G − 給金 '+wages+'G　入金 '+net+'G</p>'+
   '<h3>農村で暮らす仲間</h3>'+s.reserve.map(p=>row('member-'+p.i,p.name,planned(p.i)?'翌朝出発':summary(p))).join('')+
   (s.reserve.length?'':'<p>村の雇用所で仲間を迎えられます。</p>'))
 }
 function board(){
  const full=s.reserve.length>=capacity
  panel('雇用所　'+s.gold+' G',act('v-home','農村へ')+act('v-plan','編成')+
   '<p>'+(full?'控えが満員です。':'毎朝、各兵種から１人ずつ志願します。雇用後は控えに加わります。')+'</p>'+
   candidates(s).map((a,i)=>!a?'<p>入隊済み</p>':
    '<div class="ij-piece"><div><em>'+a.name+'　'+role(a)+'</em><br>Lv.'+a.level+'　'+potential(a)+'　'+traits[a.trait]+'</div>'+
    act('v-buy:'+i,'雇用 '+fee(a)+'G',!full&&s.gold>=fee(a))+'</div>').join(''))
 }
 function improve(){
  const desc=['控え１人につき毎朝の収穫＋1G','毎朝薬草＋1。３つで秘薬１個','控え全員の経験と職別鍛錬が毎朝＋1']
  panel('村の開発　'+s.gold+' G',act('v-home','農村へ')+
   facilities.map((f,i)=>{
    const n=v.level[i],price=buildCost(n)
    return '<h3>'+f+'　Lv.'+n+'</h3><p>'+desc[i]+(i===1?'　薬草 '+v.herb+'/3':'')+'</p>'+
     act('v-up:'+i,n===3?'完成':'拡張 '+price+'G',n<3&&price<=s.gold)
   }).join(''))
 }
 function plans(){
  const pending=v.plans.map(({incoming,outgoing})=>{
   const a=s.reserve.find(p=>p.i===incoming),b=s.party.find(p=>p.i===outgoing)
   return row('v-cancel:'+incoming,(b?.name||'空席')+' → '+a.name,'取り消す')
  }).join('')
  panel(s.free?'明日の旅仲間':'明日の遠征隊',(s.free?act('v-inn','酒場へ'):act('v-home','農村へ'))+(s.free?'':act('v-auto','欠員の自動補充　'+(v.auto?'する':'しない')))+
   '<p>次の朝に交代します。旗手は遠征に残ります。出発前に交代相手が戦死した場合は、その空席に入ります。</p>'+
   (pending?'<h3>交代予定</h3>'+pending:'')+'<h3>遠征に出す仲間</h3>'+
   s.reserve.filter(p=>!planned(p.i)).map(a=>row('v-pick:'+a.i,a.name,summary(a))).join('')+(s.free?'':act('v-hire','雇用所へ')))
 }
 function pick(id){
  const a=s.reserve.find(p=>p.i===id);if(!a)return
  const empty=s.party.length+v.plans.filter(q=>q.outgoing===-1).length<fieldLimit(s)
  panel(a.name+'の交代相手',act('v-plan','編成へ')+
   (empty?row('v-swap:'+id+':-1','空席で出発','交代なし'):'')+
   '<p>'+(s.free?'酒場で待つ仲間':'農村に戻す兵士')+'を選んでください。護衛は交代時に解除されます。</p>'+
   s.party.filter(p=>p.job!==0&&p.hp>0&&!v.plans.some(q=>q.outgoing===p.i)).map(p=>row('v-swap:'+id+':'+p.i,p.name,summary(p))).join(''))
 }
 return function handle(k){
  const [cmd,n,m]=k.split(':')
  if(s.free){
   if(cmd==='v-inn'||cmd==='v-home'||cmd==='v-hire')return tavern()
   if(cmd==='v-invite'){invite(s,+n);return tavern()}
   if(cmd==='v-letter'&&s.visits>=3)return letter()
   if(cmd==='v-enlist'&&enlist(s))return home()
   if(['v-auto','v-buy','v-up','v-build'].includes(cmd))return
  }
  switch(cmd){
   case 'v-see':visit(true,n===undefined?-1:+n);break
   case 'v-back':visit(false);break
   case 'v-home':home();break
   case 'v-hire':board();break
   case 'v-buy':hire(s,+n);board();break
   case 'v-build':improve();break
   case 'v-up':build(s,+n);improve();break
   case 'v-plan':plans();break
   case 'v-auto':v.auto=!v.auto;plans();break
   case 'v-pick':pick(+n);break
   case 'v-swap':schedule(s,+n,+m);plans();break
   case 'v-cancel':v.plans=v.plans.filter(q=>q.incoming!==+n);plans();break
  }
 }
}
