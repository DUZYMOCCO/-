import {fieldLimit,capacity,facilities,buildCost,fee,candidates,hire,build,schedule,income} from './village.mjs?v=7'
import {advanced,potential} from './company.mjs?v=5'

export function villagePanels(s,btn,panel,jobs,traits,visit){
 const v=s.village
 const act=(id,title,enabled=true)=>enabled?btn(id,title,null,title):'<button disabled>'+title+'</button>'
 const row=(key,title,sub)=>'<button class="ij-row" data-act="'+key+'"><b>'+title+'</b><span>'+sub+'</span></button>'
 const role=a=>a.rank?advanced[a.job]:jobs[a.job]
 const summary=a=>role(a)+'　Lv.'+a.level+'　'+potential(a)
 const planned=id=>v.plans.find(q=>q.incoming===id)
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
  panel('明日の遠征隊',act('v-home','農村へ')+act('v-auto','欠員の自動補充　'+(v.auto?'する':'しない'))+
   '<p>次の朝に交代します。旗手は遠征に残ります。出発前に交代相手が戦死した場合は、その空席に入ります。</p>'+
   (pending?'<h3>交代予定</h3>'+pending:'')+'<h3>遠征に出す仲間</h3>'+
   s.reserve.filter(p=>!planned(p.i)).map(a=>row('v-pick:'+a.i,a.name,summary(a))).join('')+act('v-hire','雇用所へ'))
 }
 function pick(id){
  const a=s.reserve.find(p=>p.i===id);if(!a)return
  const empty=s.party.length+v.plans.filter(q=>q.outgoing===-1).length<fieldLimit(s)
  panel(a.name+'の交代相手',act('v-plan','編成へ')+
   (empty?row('v-swap:'+id+':-1','空席で出発','交代なし'):'')+
   '<p>農村に戻す兵士を選んでください。護衛は交代時に解除されます。</p>'+
   s.party.filter(p=>p.job!==0&&p.hp>0&&!v.plans.some(q=>q.outgoing===p.i)).map(p=>row('v-swap:'+id+':'+p.i,p.name,summary(p))).join(''))
 }
 return function handle(k){
  const [cmd,n,m]=k.split(':')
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
