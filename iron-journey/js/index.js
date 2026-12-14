import {openingText,purpose} from './purpose.mjs?v=8'
import {remembrance,monument} from './memorial.mjs?v=5'
import {frontispiece,sprig,portrait} from './storybook.js?v=4'
import {given} from './names.mjs?v=4'
import {guildPanel,guild,accept} from './guild.mjs?v=5'
import {prepareVillage} from './village.mjs?v=8'
import {villagePanels} from './village-ui.js?v=8'
import {wanderers,canOffer,offer,directory} from './wanderers.mjs?v=5'
import {offers,market,trade,arrive} from './caravan.mjs?v=5'
import {advanced,orders,upgrade} from './company.mjs?v=5'
import {companyPanels} from './panels.js?v=5'
import {loadCss} from '../../common/js/load-css.js'
import {newJourney,tick,lands,options,retreat,medicine,jobs,traits} from './travel.mjs?v=8'
import {view} from './view.js?v=8'
import {createNatureAudio} from './nature_audio.mjs?v=1'
const key=new URLSearchParams(location.search).has('rescue')?null:'iron-journey-1'
const icons={
 home:'M15 5l-7 7 7 7',
 sound:'M4 9h4l5-5v16l-5-5H4z M16 9q3 3 0 6 M19 6q6 6 0 12',
 mute:'M4 9h4l5-5v16l-5-5H4z M16 10l5 5m0-5-5 5',
 eye:'M2 12Q12 -3 22 12Q12 27 2 12 M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 party:'M15 8a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M6 20a6 6 0 0 1 12 0 M5 6q-4 3 0 5M19 6q4 3 0 5M2 18q0-4 4-4M22 18q0-4-4-4',
 journal:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
 route:'M12 2a10 10 0 1 1-.01 0 M16 7l-2 7-6 3 2-7z',
 pause:'M9 6v12 M15 6v12',play:'M7 4v16l12-8z',close:'M6 6l12 12M18 6 6 18'
}
const icon=k=>'<svg viewBox="0 0 24 24"><path d="'+icons[k]+'"/></svg>'
const btn=(id,name,k,txt='')=>'<button data-act="'+id+'" aria-label="'+name+'">'+(k?icon(k):'')+txt+'</button>'
export default {
 prepare:()=>loadCss(new URL('../style.css?v=6',import.meta.url).href),
 init(container,back){
 let s=newJourney();s.awaitingDeparture=true
 try{const data=key&&JSON.parse(localStorage.getItem(key));if(data?.party&&data.dead)s=data}catch{}
 upgrade(s);prepareVillage(s);wanderers(s)
 if(market(s)&&!s.cargo)arrive(s)
 const el=document.createElement('div');el.className='ij'
 container.replaceChildren(el)
 el.innerHTML=`<div class="ij-ui">
 <header>${btn('home','工房へ','home')}<button class="ij-place" data-act="purpose" aria-label="旅の目的"><small></small><h1></h1>${sprig}<span class="ij-sub"></span></button><aside>${btn('sound','自然音','mute')}${btn('hide','鑑賞','eye')}</aside></header>
 <footer><div class="ij-alert"></div><div class="ij-toast"></div>
 <nav class="ij-farmnav" hidden>${btn('v-back','遠征に戻る','home','遠征へ')}${btn('v-home','農村',null,'農村')}${btn('v-hire','雇用',null,'雇用')}${btn('v-plan','編成',null,'編成')}</nav><nav class="ij-expedition">${btn('party','旅団','party','旅団')}${btn('route','旅先','route','旅先')}${btn('journal','旅日誌','journal','日誌')}<i></i>${btn('pause','一時停止','pause')}${btn('speed','速度',null,'1×')}</nav></footer>
 </div><section hidden></section>`
 const $=q=>el.querySelector(q),bar=$('section')
 let villageMode=false,speed=1,paused=false,focus=-1,hidden=false,ctx,audio,sound=false,raf,prev=performance.now(),elapsed=0,acc=0,lastSave=0,toast='',until=0,saveError=false
 function save(){if(!key)return;try{localStorage.setItem(key,JSON.stringify(s));saveError=false}catch{saveError=true}}
 function notify(msg){toast=msg;until=performance.now()+4800}
 const world=view(el,id=>{
  if(s.awaitingDeparture)return
  if(!bar.hidden){bar.hidden=true;return}
  if(hidden){hide(false);return}
  if(id===monument.id){roster(true);return}
  if(id<0){world.reset();focus=-1;notify(villageMode?'農村を見渡す':'旅団全体を追跡');return}
  profile(id)
 })
 function hide(b){hidden=b;$('.ij-ui').hidden=b}
 function opening(){
  el.classList.add('ij-opening')
  bar.hidden=false;bar.setAttribute('aria-label','旅のはじまり')
  bar.innerHTML='<div class="ij-title"><small>IRON SQUAD　✦　遠い旅路</small><h2>'+(s.beginnings?'湖畔の迷子':'湖畔の村へ')+'</h2></div>'+frontispiece+
   '<div class="ij-page">'+openingText(s)+
   '<p class="ij-oath">'+(s.beginnings?'四人の捜索を見守ろう。気になる仲間に触れて「この兵士を追う」を選べます。':'あなたは旅団長。歩くのも戦うのも仲間たちに任せ、倒れた仲間には秘薬を。救助が遅れると、もう会えません。')+'</p>'+
   btn('depart','出発する','route','出発する')+'</div>'
 }
 function showPurpose(){
  const {today,tomorrow,goal,hint}=purpose(s)
  panel('旅の目的','<h3>'+goal+'</h3><p>'+hint+'</p><em>今日　'+lands[s.land][0]+'</em><p>'+today+'</p><em>明日　'+lands[tomorrow][0]+'</em><p>'+lands[tomorrow][1]+'</p>'+
   btn('route','旅先を選ぶ','route','旅先を選ぶ')+btn('party','仲間を見る','party','仲間を見る')+
   '<h3>旅のはじまり</h3>'+openingText(s))
 }
 function panel(title,body){
  bar.hidden=false;bar.innerHTML='<div class="ij-head"><h2>'+title+'</h2>'+btn('close','閉じる','close')+'</div>'+frontispiece+'<div class="ij-page">'+body+sprig+'</div>';bar.scrollTop=0
 }
 const village=villagePanels(s,btn,panel,jobs,traits,(active,id=-1)=>{
  villageMode=active;focus=id;bar.hidden=true;world.visit(active,id)
  $('.ij-farmnav').hidden=!active;$('.ij-expedition').hidden=active
  $('.ij-alert').hidden=active
  notify(id===monument.id?'碑をタップして追悼録を開く':active?'農村を訪問中　遠征は一時停止':'遠征隊に戻りました')
 })
 const company=companyPanels(s,btn,panel,profile,roster,lands)
 function profile(id){
  const a=[...s.party,...s.reserve,...s.dead].find(a=>a.i===id);if(!a)return
  const friends=Object.keys(a.bonds).map(n=>[...s.party,...s.reserve,...s.dead].find(p=>p.i===+n)?.name+' ×'+a.bonds[n]).join('　')
  panel(a.name,portrait(a)+'<em>'+(s.free&&a.job===0?'旅の先導役':a.rank?advanced[a.job]:jobs[a.job])+'　Lv.'+a.level+'　'+traits[a.trait]+'</em><p>討伐 '+a.kills+'　救助 '+a.rescues+'　'+(a.day?a.day+'日目に戦死':'HP '+Math.max(0,Math.ceil(a.hp)))+'</p>'+
   (a.day?remembrance(s,a,btn):'')+company.details(a)+(friends?'<p>助け合った仲間<br>'+friends+'</p>':'')+(a.day?'':s.reserve.includes(a)?btn('v-see:'+id,'農村で追跡','eye','村で追う')+btn('v-plan','編成',null,'編成')+btn('v-home','農村',null,'農村へ'):btn('follow-'+id,'追跡','eye','この兵士を追う')+btn('ward-'+id,'護衛',null,s.ward===id?'護衛を解除':'護衛をつける')+'<p>護衛は１人まで。被害を４割抑え、危なくなったら後退し、優先して救助を受けます。</p>')+
   a.log.map(line=>'<p>'+line+'</p>').join(''))
 }
 function roster(dead=false){
  panel(dead?'追悼録':(s.free?'旅仲間　':'旅団　')+s.party.length+'人',(dead?'':s.free?btn('v-inn','酒場',null,'酒場')+(s.visits>=3?btn('v-letter','本陣からの手紙',null,'本陣からの手紙'):''):btn('v-home','川辺の農村',null,'農村・雇用'))+btn(dead?'party':'dead',dead?'旅団':'追悼録',null,dead?'旅団へ':'追悼録　'+s.dead.length+'人')+
   (dead?btn('v-see:-2','追悼碑',null,'追悼碑を訪ねる')+(s.dead.length?'':'<p>まだ碑に刻まれた名前はありません。</p>'):btn('all','全体を追う',null,'全体を追う'))+(dead?'':btn('command','作戦',null,orders[s.order])+btn('report:0','戦報',null,'戦報'))+
   (dead?s.dead:s.party).map(a=>'<button class="ij-row" data-act="member-'+a.i+'">'+portrait(a)+'<b>'+(a.i===s.ward?'◆ ':'')+a.name+'</b><span>'+(s.free&&a.job===0?'旅の先導役':a.rank?advanced[a.job]:jobs[a.job])+'　'+(dead?a.day+'日目':a.hp<=0?'要救助':('Lv.'+a.level+'　HP '+Math.ceil(a.hp)))+'</span></button>').join(''))
 }
 function route(){
  panel('明日の旅先',btn('market','行商人',null,'行商人　'+s.gold+' G')+btn('others','旅仲間',null,'旅仲間')+btn('guild','ギルド',null,'ギルド')+'<p>今日の目的　'+purpose(s).today+'</p>'+btn('safe','自動撤退',null,'２人倒れたら自動撤退　'+(s.safe?'する':'しない'))+
  '<p>旅先の「低〜極」は危険度。救助が遅れると仲間を失います。秘薬は毎朝１個補充されます。</p>'+
  [-1,...options(s)].map(n=>'<button class="ij-row" data-act="go:'+n+'">'+(n===s.next?'◆ ':'')+(n<0?'おまかせ':lands[n][0])+'<span>'+(n<0?'':lands[n][1]+'　'+['低','中','高','低','極','中'][n])+'</span></button>').join(''))
 }
 function renderUI(){
  const partyBtn=$('.ij-expedition [data-act="party"]')
  const title=s.free?(s.visits>=3?'仲間 ✉':'仲間'):'旅団'
  if(partyBtn.getAttribute('aria-label')!==title){
   partyBtn.setAttribute('aria-label',title);partyBtn.innerHTML=icon('party')+title
  }
  const p=s.party.find(p=>p.i===focus),down=s.party.filter(a=>a.hp<=0).sort((a,b)=>a.bleed-b.bleed)
  $('small').textContent='旅の記録　✦　'+s.day+'日目'
  $('h1').textContent=villageMode?(focus===monument.id?'追悼碑':'川辺の農村'):lands[s.land][0]
  $('.ij-sub').textContent=villageMode?(focus===monument.id?'川辺の農村　✦　'+s.dead.length+'名':'控え '+s.reserve.length+'人　'+s.gold+' G　遠征停止中'):s.phase+' '+s.party.length+'人 · '+(p?given(p)+'を追跡中':s.phase==='野営'?(s.fled?'撤退後の休息':'焚き火を囲む'):purpose(s).today)
  $('.ij-toast').textContent=saveError?'保存できません。空き容量をご確認ください':performance.now()<until?toast:''
  const alert=$('.ij-alert')
  const visitor=wanderers(s),share=canOffer(s,visitor)
  const html=(share?btn('share','秘薬を分ける',null,visitor.name+'に秘薬を１個分ける'):'')+(market(s)?btn('market','行商人',null,'行商人　'+s.gold+' G'):'')+(down.length?'<strong>'+given(down[0])+'　あと '+Math.max(0,down[0].bleed).toFixed(1)+'秒</strong>'+(s.herbs?btn('heal','秘薬',null,'秘薬 ×'+s.herbs):''):'')+(s.phase==='交戦'?btn('retreat','撤退',null,'撤退'):'')
  if(alert.dataset.mode!==[!!down.length,s.herbs,s.phase,s.gold,share].join()){
   alert.innerHTML=html;alert.dataset.mode=[!!down.length,s.herbs,s.phase,s.gold,share].join()
  }else if(down.length)alert.querySelector('strong').textContent=given(down[0])+'　あと '+Math.max(0,down[0].bleed).toFixed(1)+'秒'
 }
 el.onclick=e=>{
  const b=e.target.closest('button');if(!b)return
  const k=b.dataset.act
  if(k==='depart'&&s.awaitingDeparture){
   s.awaitingDeparture=false;bar.hidden=true;bar.removeAttribute('aria-label')
   el.classList.remove('ij-opening');prev=performance.now()
   s.events.unshift(s.beginnings?'１日目　四人で迷子のミオを捜しに、朝霧の湖畔へ。':'１日目　朝霧の湖畔へ。三十人で村に薬を届ける旅が始まった。')
   prevEvent=s.events[0];notify('行き先をタップすると、旅の目的を読めます')
  }
  if(k==='purpose'&&!s.awaitingDeparture)showPurpose()
  if(k.startsWith('v-'))village(k)
  company.handle(k)
  if(k==='guild'||k.startsWith('guild-job:')||k==='guild-drop'){
   if(k==='guild-drop')guild(s).active=null
   if(k.startsWith('guild-job:'))accept(s,k.split(':')[1])
   guildPanel(s,btn,panel,lands)
  }
  if(k==='others')directory(s,lands,btn,panel)
  if(k==='share')offer(s)
  if(k==='market'||k.startsWith('trade-')){
   if(k!=='market')trade(s,k.slice(6))
   offers(s,btn,panel,lands)
  }
  if(k==='home'){dispose();back();return}
  if(k==='pause'){paused=!paused;b.innerHTML=icon(paused?'play':'pause');b.setAttribute('aria-label',paused?'再開':'一時停止')}
  if(k==='speed'){speed=speed===1?2:speed===2?4:1;b.textContent=speed+'×'}
  if(k==='hide')hide(true)
  if(k==='sound'){
   ctx??=new AudioContext();ctx.resume()
   audio??=createNatureAudio({getContext:()=>ctx});sound=!sound;audio.setMuted(!sound);b.innerHTML=icon(sound?'sound':'mute')
  }
  if(k.startsWith('ward-')){const id=+k.slice(5);s.ward=s.ward===id?-1:id;profile(id)}
  if(k==='party'||k==='dead')roster(k==='dead')
  if(k==='route')route()
  if(k==='safe'){s.safe=!s.safe;route()}
  if(k==='journal')panel('旅日誌',btn('purpose','旅の目的','route','旅の目的')+btn('guild','ギルド',null,s.guild?.active?'依頼　'+s.guild.active.progress+'/'+s.guild.active.need:'ギルド')+btn('report:0','戦闘報告',null,'戦闘報告')+btn('relics','旅の記念品',null,'旅の記念品　'+(s.relics?.length||0)+' / 6')+(s.events.map(line=>'<p>'+line+'</p>').join('')||'<p>旅団は夜明けとともに歩き出した。</p>'))
  if(k==='relics')panel('旅の記念品',lands.map(([name],i)=>{
   const a=s.relics?.find(q=>q.land===i)
   return '<p>'+name+'　'+(a?a.title+'<br>'+a.day+'日目　'+a.name:'未入手')+'</p>'
  }).join('')+btn('journal','日誌へ',null,'日誌へ'))
  if(k==='close'||k==='later')bar.hidden=true
  if(k==='retreat')retreat(s)
  if(k==='heal')medicine(s)
  if(k.startsWith('go:')){s.next=Number(k.slice(3));bar.hidden=true;notify('明日の旅先　'+(lands[s.next]?.[0]||'おまかせ'))}
  if(k.startsWith('member-'))profile(+k.split('-')[1])
  if(k.startsWith('follow-')||k==='all'){if(villageMode)village('v-back');focus=k==='all'?-1:+k.split('-')[1];world.follow(focus);bar.hidden=true}
  save();renderUI()
 }
 function visibility(){save();prev=performance.now();audio?.setPaused(document.hidden)}
 document.addEventListener('visibilitychange',visibility);window.addEventListener('pagehide',save)
 function dispose(){
  cancelAnimationFrame(raf);save();world.dispose();audio?.dispose();ctx?.close()
  document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',save);el.remove()
 }
 let prevEvent=s.events[0],lastPhase=s.phase
 function frame(now){
  if(!el.isConnected){dispose();return}
  raf=requestAnimationFrame(frame)
  if(document.hidden||now-prev<15)return
  const real=Math.min(.2,(now-prev)/1000);prev=now
  const dt=s.awaitingDeparture||villageMode||paused||!bar.hidden?0:real*(s.party.some(a=>a.hp<=0)&&!hidden?1:speed)
  acc+=dt;elapsed+=dt
  while(acc>=.05){tick(s,.05);acc-=.05}
  if(focus>=0&&!(villageMode?s.reserve:s.party).some(a=>a.i===focus)){focus=-1;world.reset()}
  if(prevEvent!==s.events[0]){prevEvent=s.events[0];notify(prevEvent);save()}
  if(lastPhase!==s.phase){
   lastPhase=s.phase
   if(s.phase==='野営'&&!s.fled){
    const {tomorrow}=purpose(s)
    notify(s.free&&s.visits===3?'本陣から手紙が届いた。「仲間」で読めます。':s.free&&s.day===1?'ミオはお母さんのもとへ。「仲間」から酒場に立ち寄れます。':s.beginnings&&s.day===1?'ミオはお母さんのもとへ。明日は'+lands[tomorrow][0]+'へ。':lands[s.land][2].startsWith('の')?'故郷の村に到着。明日は'+lands[tomorrow][0]+'へ。':lands[s.land][2]+' 明日は'+lands[tomorrow][0]+'へ。')
   }
  }
  if(now-lastSave>4000){save();lastSave=now}
  world.draw(s,dt,real)
  audio?.update(real,{biome:'forest',time:elapsed,night:!villageMode&&s.phase==='野営'?1:0,riverDist:villageMode?6:[0,2,5].includes(s.land)?8:90,playerSpeed:s.phase==='行軍'?2:0,inTallGrass:true})
  if(Math.floor(now/100)!==Math.floor((now-real*1000)/100))renderUI()
 }
 if(s.awaitingDeparture)opening()
 else notify('旅の目的は「日誌」から読み返せます')
 renderUI();raf=requestAnimationFrame(frame)
 }
}
