import {VEHICLE_POINTS} from './crew-vehicle-points.js';
import {mainPractice} from './main-practice.js';

import {CREW_ROSTER,CREW_SEATS,CREW_SEAT_LABEL,crewFor,assignCrew,crewModifiers} from './crew.js'

const scale=n=>'<b>'+n+'</b><span aria-hidden="true"> / 5</span>'
const signed=n=>(n>=0?'+':'')+n+'%'
const percent=n=>Math.round((n-1)*100)
const groups=[
 ['索敵',[['赤外線',x=>x.sensor.infrared],['レーダー',x=>x.sensor.radar],['ソナー',x=>x.sensor.sonar],['感知距離',x=>x.range],['識別力',x=>x.identification]]],
 ['AI・連携',[['反応速度',x=>x.response],['判断力',x=>x.judgment],['発見の共有',x=>x.sharing],['命令順守',x=>x.command],['追従・自律行動',x=>x.escort],['引きつけ',x=>x.taunt]]],
 ['搭乗・砲手',[['運転',x=>x.drive],['主砲',x=>x.main],['副砲',x=>x.secondary],['特殊兵装',x=>x.special],['命中精度',x=>x.hit],['リロード',x=>x.reload],['装弾支援',x=>x.loadingSupport],['ホーミング支援',x=>x.homingSupport]]],
 ['武器種・交戦距離',[['実弾',x=>x.ammo],['エネルギー',x=>x.energy],['プラズマ',x=>x.plasma],['水中専用',x=>x.underwater],['遠距離・狙撃',x=>x.sniper],['近距離',x=>x.close]]]
]
function statRow(label,old,candidate,format){
  return '<div><dt>'+label+'</dt><dd>'+format(old)+' <span aria-hidden="true">→</span> '+format(candidate)+'</dd></div>'
}
function name(id){return CREW_ROSTER[id]?.name??'空席'}
function location(state,id,chassisNames){
  for(const chassis of state.garage)
    for(const [seat,occupant] of Object.entries(crewFor(state,chassis)))
      if(occupant===id)return chassisNames[chassis]+'・'+CREW_SEAT_LABEL[seat]
  return '待機中'
}
const occupant=(seat,id)=>id?name(id):seat==='main'?'少年':'空席';
const pins={driver:[80,80],main:[50,15],secondary:[82,17],special:[18,20],support:[20,78]};
const symbols={driver:'⌾',main:'⊕',secondary:'⊙',special:'◇',support:'+'};
function vehicle(chassis,armor,seats,seat,button,label){
  const skin=['patch','shell'].includes(armor)?armor:'bare';
  const src=new URL(`./crew-${chassis}-${skin}.webp`,import.meta.url).href;
  const items=CREW_SEATS[chassis];
  return `<div class="crew-vehicle" aria-label="${label}の座席図">
    <img src="${src}" alt="" width="720" height="480" draggable="false">
    <svg class="crew-leaders" aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
      ${items.map(s=>{const [x,y]=pins[s], [u,v]=VEHICLE_POINTS[chassis][s];return `<g class="${s===seat?'picked':''}"><path d="M${x},${y} L${x},${v} L${u},${v}"/><ellipse cx="${u}" cy="${v}" rx="1.1" ry="1.65"/></g>`}).join('')}
    </svg>
    ${items.map(s=>{const [x,y]=pins[s],person=occupant(s,seats[s]);return button('crew-seat',`<span aria-hidden="true">${symbols[s]}</span><b>${CREW_SEAT_LABEL[s]}</b><small>${person}</small>`,{id:s,selected:seat===s,cls:'crew-pin',extra:`style="--x:${x}%;--y:${y}%"`});}).join('')}
  </div>`;
}
export function crewMenu(state,{chassis,seat,selected,button,chassisNames,armor}){
  const seats=crewFor(state,chassis),old=CREW_ROSTER[seats[seat]],next=CREW_ROSTER[selected],preview=seat?assignCrew(state,chassis,seat,selected):state
  const beforeMain=crewModifiers(state,chassis,'main'),afterMain=crewModifiers(preview,chassis,'main')
  const before=crewModifiers(state,chassis,seat==='secondary'||seat==='special'?seat:'main')
  const after=crewModifiers(preview,chassis,seat==='secondary'||seat==='special'?seat:'main')
  const practice=mainPractice(state.mainPractice);
  const weapons=seat==='secondary'||seat==='special'?CREW_SEAT_LABEL[seat].replace('席',''):'主砲'
  const fmt=(n)=>n===null?'—':scale(n)
  return `<section class="crew-sheet" aria-labelledby="crew-heading">
    <div class="crew-map-side">
      <h2 id="crew-heading">乗員編成</h2>
      <p>車体の席をタップして、担当を選ぶ。</p>
      ${state.garage.length===1?`<p class="crew-chassis-label">${chassisNames[chassis]}</p>`:`<div class="crew-picker crew-chassis-picker" aria-label="編成する車体">${state.garage.map(c=>button('crew-chassis',chassisNames[c],{id:c,selected:c===chassis})).join('')}</div>`}
      ${vehicle(chassis,armor,seats,seat,button,chassisNames[chassis])}
    </div>
    <div class="crew-drawer">
      ${!seat?'<div class="crew-idle"><b>どの席に乗せる？</b><p>席を選ぶと、ロボットの候補がここに出る。</p></div>':`    <h3>${CREW_SEAT_LABEL[seat]}の担当を選ぶ</h3>
    <div class="crew-picker crew-roster" aria-label="ロボット候補">
      ${Object.entries(CREW_ROSTER).map(([id,bot])=>button('crew-pick',bot.name+'<small>'+location(state,id,chassisNames)+'</small>',{id,selected:id===selected})).join('')}
      ${button('crew-pick',(seat==='main'?'少年に戻す':'空席にする'),{id:'none',selected:selected===null})}
    </div>
    <div class="crew-compare"><h3>${CREW_SEAT_LABEL[seat]}：${occupant(seat,seats[seat])} → ${occupant(seat,selected)}</h3>
      ${next?'<p>'+next.kind+'</p>':''}
      <dl aria-label="載せ替え前後の車体補正">
        ${statRow(weapons+'の攻撃',percent(before.attack),percent(after.attack),signed)}
        ${weapons!=='主砲'?statRow('主砲の攻撃',percent(beforeMain.attack),percent(afterMain.attack),signed):''}
        ${statRow('車体防御',percent(before.defense),percent(after.defense),signed)}
        ${statRow(weapons+'の再装填時間',percent(before.reload),percent(after.reload),signed)}
        ${seat==='support'?statRow('支援席の装弾支援',before.loadingSupport,after.loadingSupport,scale):''}
        ${seat==='support'?statRow('支援席のホーミング支援',before.homingSupport,after.homingSupport,scale):''}
      </dl>
    </div>
    ${button('crew-confirm','この編成にする',{disabled:preview===state,cls:'crew-confirm'})}
    ${groups.map(([label,rows])=>`<details class="crew-details"><summary>${label}の比較</summary><dl>
       ${rows.map(([label,fn])=>statRow(label,old?fn(old):null,next?fn(next):null,fmt)).join('')}
    </dl></details>`).join('')}
    `}
    <details class="crew-details crew-practice"><summary>少年の主砲熟練：+${practice.bonus}%</summary><p>主砲席が空いているときは少年が担当。${practice.next===null?'最大':('命中 '+practice.hits+' / '+practice.next)}</p></details>
    </div>
  </section>`
}
