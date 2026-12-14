import {drawName,usedNames,given} from './names.mjs?v=4'
import {advance} from './guild.mjs?v=5'
import {prepareVillage,dawn,fieldLimit} from './village.mjs?v=8'
import {encounter} from './wanderers.mjs?v=5'
import {arrive,traders} from './caravan.mjs?v=5'
import {upgrade,enroll,train,awaken,stats,note,inherit,beginBattle,credit,endBattle,formation} from './company.mjs?v=5'
export const lands = [
 ['朝霧の湖畔','湖畔の村へ薬を届ける','薬を届けた村人から、焼きたてのパンをもらった。'],
 ['琥珀の丘','行商人の護衛','商隊を峠まで送り届けた。報酬は紅茶と香辛料。'],
 ['白銀の峠','雪の古城を調べる','古城の地下から、海を渡る古い地図を持ち帰った。'],
 ['花霞の街道','故郷を訪ねる','の故郷で、村じゅうの家に灯りがともった。'],
 ['暮影の要塞','魔王の討伐','魔王が倒れ、街道に旅人が戻った。'],
 ['紺碧の入江','海の向こうの港を探す','帆船の見える岬に旅団の旗を立てた。']
]
export const jobs=['旗手','治療師','盾兵','弓兵','剣士','槍兵']
export const traits=['世話好き','向こう見ず','のんびり屋','慎重派','負けず嫌い']
export const road=d=>4*Math.sin(d*.062)+1.7*Math.sin(d*.14)
function recruit(i,name){
 return {name,i,job:i===0?0:1+(i*7+3)%5,trait:(i*7+Math.floor(i/5))%5,hp:100,x:(i%3-1)*1.4,z:Math.floor(i/3)*1.55,cd:0,level:1,xp:0,kills:0,rescues:0,bonds:{},log:[],face:0}
}
export function fresh(size=30,free=false){
 const used=new Set()
 const s=upgrade({free,relics:[],ward:-1,dead:[],serial:0,safe:false,herbs:4,day:1,time:0,d:0,land:0,next:-1,won:false,phase:'行軍',enemies:[],events:[],miles:0,visits:0,party:Array.from({length:size},(_,i)=>recruit(i,drawName(used)))})
 prepareVillage(s)
 return s
}
export function newJourney(){
 const s=fresh(4,true)
 s.party[3].job=2
 s.beginnings={founder:s.party[0].name,stage:'search',child:{civilian:true,child:true,x:road(29)+1.5,z:-29,face:Math.PI}}
 return s
}
function rescue(s,dt){
 const b=s.beginnings,P=s.party,guide=P[1],child=b.child
 const pause=b.stage==='found'||b.stage==='home'
 if(!pause){s.d+=dt*1.62;s.miles+=dt*1.62}
 if(b.stage==='search'&&s.d>=11){
  b.stage='trail';say(s,P[2],'あっ、赤いリボン！')
  note(s,P[2].name+'が枝に引っかかった赤いリボンを見つけた。',P[2])
 }else if(b.stage==='trail'&&s.d>=28){
  b.stage='found';b.until=s.time+5
  say(s,guide,'ミオ、迎えにきたよ。')
  note(s,guide.name+'が湖のほとりでミオを見つけた。',guide)
 }else if(b.stage==='found'&&s.time>=b.until){
  b.stage='escort';say(s,guide,'手をつなごう。村まで一緒だよ。')
 }else if(b.stage==='escort'&&s.d>=58){
  b.stage='home';b.until=s.time+6;say(s,P[0],'ミオ、お母さんだよ！')
 }else if(b.stage==='home'&&s.time>=b.until){
  b.stage='done';s.phase='野営';s.time=84;s.visits++;arrive(s)
  s.relics.push({land:0,title:'赤いリボン',name:guide.name,day:1})
  for(const a of P)grow(a,4)
  note(s,'母の胸に飛び込んだミオは、'+guide.name+'に赤いリボンをくれた。村の酒場に旅人が集まっているそうだ。',guide)
  return
 }
 P.forEach((a,i)=>{
  const d=s.d-Math.floor(i/2)*1.7
  walk(a,a===guide&&b.stage==='found'?{x:child.x-.8,z:child.z+.3}:{x:road(d)+(i%2?1:-1)*.72,z:-d},3,dt)
 })
 if(b.stage==='escort')walk(child,{x:guide.x+.75,z:guide.z+.1},3.4,dt)
 if(b.stage==='home')walk(child,{x:road(61)+1,z:-60.4},3.5,dt)
}
function grow(p,n){
 p.xp+=n
 if(p.xp>=10){p.level++;p.xp-=10}
}
function say(s,a,text){
 s.speech={id:a.i,text,until:s.time+3.4}
}
function help(s,a,b){
 say(s,a,given(b)+'、肩を貸すよ！')
 b.bleed=0;b.care=0;b.hp=55;b.flash=.4;a.rescues++;advance(s,"save",1,a);grow(a,4);train(a,2,5);credit(s,a,"aid");awaken(s,b)
 for(const [p,q] of [[a,b],[b,a]])p.bonds[q.i]=(p.bonds[q.i]||0)+1
 note(s,a.name+'が'+b.name+'を助け起こした。'+(a.bonds[b.i]===2?' 二人は親友になった。':''),a,b)
}
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
function nearest(a,list){
 let target,min=Infinity
 for(const b of list){const d=dist(a,b);if(d<min){min=d;target=b}}
 return target
}
function walk(a,b,speed,dt,stop=.09){
 const r=dist(a,b),step=Math.min(speed*dt,Math.max(0,r-stop))
 a.walk=step/dt
 if(r>.1)a.face=Math.atan2(b.x-a.x,a.z-b.z)
 if(step){a.x+=(b.x-a.x)*step/r;a.z+=(b.z-a.z)*step/r}
 return r<=stop+.12
}
export function options(s){return lands.map((_,i)=>i).filter(i=>i!==s.land&&(i!==4||(!s.won&&(s.beginnings?s.visits>=6:s.day>=3))))}
export function nextLand(s){
 const choices=options(s)
 return choices.includes(s.next)?s.next:!s.beginnings&&!s.won&&s.day===3?4:choices.find(i=>i>s.land)??choices[0]
}
const finds=['銀の薬匙','琥珀の穂飾り','星読みの羅針盤','桜色の手紙','魔王の折れた角','青い貝笛']
function keepsake(s,p){
 s.relics??=[]
 if(s.relics.some(r=>r.land===s.land))return
 const title=finds[s.land]
 s.relics.push({day:s.day,name:p.name,title,land:s.land})
 note(s,p.name+'が旅の記念に「'+title+'」を持ち帰った。',p)
}
function incident(s){
 const p=s.party[(s.day*7+s.land)%s.party.length]
 const q=s.party[(s.day*7+s.land+1)%s.party.length]
 if(s.land===0){
  s.herbs=Math.min(5,s.herbs+1);note(s,p.name+'が水辺で月白草を見つけた。秘薬を１個調合。',p)
 }else if(s.land===1){
  q.hp=Math.max(1,q.hp-20);grow(q,3);note(s,q.name+'が横転した荷車を起こして手を痛めた。',q)
 }else if(s.land===2){
  p.hp=Math.max(1,p.hp-32);note(s,p.name+'が雪道で足をくじいた。'+q.name+'が荷物を引き受けた。',p,q)
 }else if(s.land===3){
  grow(p,6);note(s,p.name+'が村の子供たちに稽古をつけた。',p)
 }else if(s.land===5){
  grow(q,4);grow(p,4);note(s,p.name+'と'+q.name+'が漁師に星の読み方を教わった。',p,q)
 }else note(s,'要塞の鐘が鳴る。魔王の気配に、一行は足を速めた。')
}
export function retreat(s){
 if(s.phase!=='交戦')return
 if(!s.party.some(p=>p.hp<=0))endBattle(s,'撤退');s.enemies=[];s.phase='撤収';s.fled=true
 note(s,'撤退の合図。生きている仲間が救助に走った。')
}
export function medicine(s){
 const p=s.party.filter(p=>p.hp<=0).sort((a,b)=>a.bleed-b.bleed)[0]
 if(!p||!s.herbs)return
 s.herbs--;awaken(s,p);p.hp=65;p.bleed=0;p.care=0;note(s,p.name+'に秘薬を使い、一命を取り留めた。',p)
}
export function tick(s,dt){
 upgrade(s);prepareVillage(s)
 const P=s.party
 for(const a of [...P]){
  if(a.hp>0)continue
  a.bleed-=dt
  if(a.bleed>0)continue
  note(s,a.name+'は'+lands[s.land][0]+'で帰らぬ人となった。',a)
  for(const friend of [...P,...s.reserve]){
   if(friend.hp>0&&friend.bonds[a.i])note(s,friend.name+'は'+a.name+'の形見を胸に、別れを告げた。',friend)
  }
  if(s.ward===a.i)s.ward=-1
  if(a.job===0){
   const successor=P.find(p=>p.hp>0&&p.job===4)||P.find(p=>p.hp>0)
   if(successor){successor.job=0;note(s,successor.name+'が'+a.name+'の旗を継いだ。',successor)}
  }
  inherit(s,a);a.day=s.day;a.place=lands[s.land][0];s.dead.unshift(a);P.splice(P.indexOf(a),1)
 }
 if(!P.length){endBattle(s,'全滅');s.phase='野営';s.time=112;s.enemies=[];s.fled=true}
 const before=s.time
 s.time+=dt
 if(s.beginnings&&s.day===1&&s.phase!=='野営'){rescue(s,dt);return}
 if(s.phase==='行軍'&&before<7&&s.time>=7){
  const a=P[(s.day*3+7)%P.length]
  say(s,a,['湖が光ってるよ。','あの風車まで競争だ！','足元に気をつけて。','花びら、髪についてるよ。','みんなで帰ろう。','潮の匂いがする！'][s.land])
 }
 if(s.phase==='行軍'&&s.d<94&&s.d+dt*1.62>=94){
  const guest=traders[(s.day+2*s.land)%traders.length]
  const a=P.find(a=>a.job===0)||P[0]
  say(s,a,guest+'の荷車だ！')
  note(s,'行商人の'+guest+'と合流。今夜は一緒に野営する。',a)
 }
 if(s.phase==='行軍'&&before<62&&s.time>=62){
  const a=P.find(a=>a.rescues>0&&a.hp>0)||P[0]
  say(s,a,['水は足りてる？','もう少し先を見てくる！','そろそろ休もうよ。','足音が聞こえたような…','明日は先頭を歩くぞ。'][a.trait])
 }
 if(s.phase==='野営'&&s.time>=112){
  s.land=nextLand(s)
  s.herbs=Math.min(5,s.herbs+1)
  const wiped=!P.length
  s.day++;dawn(s)
  const used=usedNames(s)
  const count=s.free?(P.length?0:1):wiped?Math.max(0,12-P.length):s.village.auto?3:0
  for(let k=0;k<count&&P.length<fieldLimit(s);k++){
   const n=++s.serial,a=recruit((n*7)%29+1,drawName(used))
   a.i=29+n;enroll(a,s.day);P.push(a);note(s,a.name+(s.free?'が倒れた一行の旅日誌を拾い、旅を引き継いだ。':'が旅団に加わった。'),a)
  }
  if(!P.some(a=>a.job===0))P[0].job=0
  s.speech=null;s.encounter=s.won?((s.day-1)%5===1?'休息':(s.day-1)%3===0?'群狼':(s.day-1)%4===0?'巨獣':'魔獣'):'魔獣'
  s.remembered=false;s.incident=false;s.fled=false;s.next=-1;s.time=0;s.d=0;s.phase='行軍';s.fought=false
  P.forEach((a,i)=>Object.assign(a,{fed:!!s.meal,hp:100,x:(i%3-1)*1.4,z:Math.floor(i/3)*1.55,face:0}))
  s.meal=false
  note(s,lands[s.land][0]+'へ、夜明けに出発。')
 }
 const boss=s.land===4
 if(s.phase==='行軍'){
  s.d+=1.62*dt;s.miles+=1.62*dt
  if(!s.incident&&s.d>=19){incident(s);s.incident=true}
  if(!s.fought&&s.d>=46&&s.encounter==='休息'){
   s.fought=true
   const a=P[s.day%P.length],b=P[(s.day+2)%P.length]
   grow(a,4);grow(b,4)
   note(s,'街道は穏やかだ。'+a.name+'と'+b.name+'が旅の歌を作った。',a,b)
  }else if(!s.fought&&s.d>=46){
   s.phase='交戦';s.fought=true;beginBattle(s)
   const small=s.free||(s.beginnings&&!boss&&!s.won&&P.length<20)
   s.enemies=Array.from({length:small?Math.max(1,Math.floor(P.length*.45)):boss?15:s.encounter==='群狼'?17:s.encounter==='巨獣'?4:[8,10,13,6,15,11][s.land]},(_,i)=>({x:road(55)+i%5*1.9-4,z:-56-Math.floor(i/5)*2,giant:s.encounter==='巨獣',wolf:s.encounter==='群狼',hp:boss&&!i?(s.free?360:1150):s.encounter==='巨獣'?620:s.encounter==='群狼'?125:115+Math.min(110,s.day*5),boss:boss&&!i,cd:0,face:Math.PI}))
   note(s,boss?'要塞の前で魔王と対峙した。':'街道に'+(s.encounter||'魔獣')+'の群れが現れた。')
  }else if(s.d>=122){
   s.phase='野営';s.visits++;s.time=84;arrive(s)
   const host=P[(s.day*11)%P.length]
   keepsake(s,host);advance(s,"arrive",1,host)
   if(s.beginnings&&s.visits===3)note(s,'旅人が言った。「街道の魔獣は、みんな同じ焼き印をつけていたよ」')
   if(s.beginnings&&s.visits===6)note(s,'焼き印は暮影の要塞の紋章だった。魔獣を放った魔王の居場所がわかった。')
   if(s.free&&s.visits===3)note(s,'本陣から入隊の誘いが届いた。返事はいつでもいいそうだ。')
   if(!boss)note(s,(s.land===3?host.name:'')+lands[s.land][2],host)
   for(const p of P)grow(p,2)
   s.gold+=35;note(s,"旅の報酬 35G。軍資金は"+s.gold+"Gになった。")
   if(s.land===5)s.herbs=Math.min(5,s.herbs+2)
  }
 }
 encounter(s,P.filter(a=>a.hp<=0))
 const line=formation(s)
 const alive=P.filter(p=>p.hp>0),down=P.filter(p=>p.hp<=0),busy=new Set()
 if(!alive.length)return
 if(s.phase==='野営'&&!s.remembered&&s.time>=97){
  s.remembered=true
  const a=P.find(p=>s.dead.some(b=>p.bonds[b.i]))
  if(a){
   const b=s.dead.find(b=>a.bonds[b.i])
   say(s,a,given(b)+'も、ここが好きだったろうな。')
   note(s,a.name+'は焚き火のそばで、亡き'+b.name+'の話をした。',a)
  }else{
   const p=P[s.day%P.length];say(s,p,"今夜は僕が見張るよ。");note(s,p.name+'が火の番を買って出た。',p)
  }
 }
 if(s.phase==='撤収'&&!down.length){endBattle(s,'撤退');s.phase='野営';s.time=84}
 if(s.safe&&down.length>=2&&s.phase==='交戦')retreat(s)
 for(const a of [...P,...s.enemies]){
  a.cd-=dt;a.flash=Math.max(0,(a.flash||0)-dt);a.swing=Math.max(0,(a.swing||0)-dt);a.walk=0
  if(a.hp<=0)continue
  const foe=a.i===undefined,i=foe?-1:line.indexOf(a)
  if(!foe&&a.i===s.ward&&alive.length>1&&a.hp<40&&s.enemies.length){
   walk(a,{x:road(s.d-9),z:9-s.d},4,dt);continue
  }
  if(!foe&&down.length&&(a.job===1||a.trait===0||!s.enemies.length||s.order===2||down.some(p=>a.bonds[p.i]>=2))){
   const needy=down.filter(p=>p.hp<=0&&!busy.has(p))
   const b=needy.find(p=>p.i===s.ward)||nearest(a,needy)
   if(b){busy.add(b);if(walk(a,b,4,dt,1)){a.swing=.32;b.care=(b.care||0)+dt*stats(a).aid
    if(b.care>=2.8){help(s,a,b);a.cd=2}}continue}
  }
  if(s.enemies.length){
   const b=nearest(a,(foe?alive:s.enemies).filter(p=>p.hp>0))
   if(!b)continue
   const attributes=foe?null:stats(a)
   if(walk(a,b,foe?(a.wolf?4.2:2.3):a.trait===1?4.8:a.trait===3?2.6:3.6,dt,foe?1.35:attributes.reach)){
    if(a.cd<=0){
     a.cd=foe?1.25:(1+i%4*.15)*(a.skill===4?.8:1);a.swing=.38;b.flash=.17
     if(foe){
      const raw=s.free&&a.boss?36:s.beginnings&&s.visits<3?23:a.boss?70:a.giant?54:a.wolf?26:33
      const damage=raw*(b.fed?.5:1)*(b.job===2?.68:1)*(b.i===s.ward?.6:1)*(1-stats(b).resist)*(b.skill===0&&b.hp<35?.5:1)
      b.fed=false;credit(s,b,'taken',Math.min(b.hp,damage));train(b,1,raw*.04);b.hp-=damage
     }else{
      credit(s,a,'damage',Math.min(b.hp,attributes.attack));train(a,0,1);b.hp-=attributes.attack
     }
     if(b.hp<=0&&foe){b.bleed=3.8+Math.random()*5;b.care=0;note(s,b.name+'が倒れた！',b)}
     if(b.hp<=0&&!foe){a.kills++;advance(s,"kill",1,a);if(b.giant||b.wolf)advance(s,b.giant?"giant":"wolf",1,a);credit(s,a,"kills");grow(a,3);if(b.boss){s.won=true;keepsake(s,a);note(s,a.name+'が最後の一撃！ '+lands[4][2],a)}}
    }
   }
  }else if(s.phase==='救護'||s.phase==='撤収'){
   a.walk=0
  }else if(s.phase==='野営'){
   const sentry=a===P[s.day%P.length]&&s.time>95
   const t=sentry?-Math.PI/2:i*2.4,r=sentry?6.3:2.6+i%4*.82
   if(walk(a,{x:road(s.d)+Math.cos(t)*r,z:-s.d+Math.sin(t)*r},3.5,dt)){a.face=sentry?0:Math.atan2(-Math.cos(t),Math.sin(t));a.hp=Math.min(100,a.hp+dt*6)}
  }else{
   const d=s.d-Math.floor(i/3)*1.58+Math.sin(s.time*.63+i)*.55+(a.trait===1?.65:0)
   walk(a,{x:road(d)+(i%3-1)*1.45+.35*Math.sin(i+s.time*.41),z:-d},2.6,dt)
  }
 }
 // Keep the front rank from collapsing into a single point around a target.
 const group=[...alive,...s.enemies]
 for(let i=0;i<group.length;i++)for(let j=0;j<i;j++){
  const a=group[i],b=group[j],r=dist(a,b)
  if(r>0&&r<1.04){const k=(1.04-r)*.42/r,x=(a.x-b.x)*k,z=(a.z-b.z)*k;a.x+=x;b.x-=x;a.z+=z;b.z-=z}
 }
 s.enemies=s.enemies.filter(a=>a.hp>0)
 if(!s.enemies.length&&s.phase==='交戦')s.phase='救護'
 if(s.phase==='救護'&&!P.some(p=>p.hp<=0)){
  s.phase='行軍';const p=P.reduce((a,b)=>a.kills>b.kills?a:b)
  if(s.battle)endBattle(s,'勝利')
  else if(!boss)note(s,'魔獣を退けた。'+p.name+'の討伐数は通算'+p.kills+'体。',p)
 }
}
