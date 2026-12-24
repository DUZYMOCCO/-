import {crewMenu} from './crew-menu.js'
import {assignCrew,crewFor,CREW_ROSTER,CREW_SEATS} from './crew.js'
import {createWorkshop, validWorkshop, rideProfile, planCraft, heatPosition, heatDirection, hitPoints, heatingScore,
  forge, equip, switchChassis, switchEngine, switchFrontKit, FRONT_KITS, loadoutStatus, ENGINE_TYPES, tieRibbon, CHASSIS, RECIPES, MATERIALS, TRAITS} from './workshop.js'
import {garageArt,armorStamp} from './garage-art.js'
import {renderReturnSummary} from './return-summary.js'

const styleURL=new URL('./workbench.css',import.meta.url).href
const pad=n=>String(n).padStart(2,'0')
const pct=n=>Math.round(n*100+1e-9)
const gradeName=['','並','良','上']
const ids=Object.keys(MATERIALS)
// Line art weights and palette match the parts catalog.
const glyphs={
 pin:'<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
 engine:'<path d="M5 8h4l2-3h5l2 3h3v9h-4l-2 2H8l-2-3H3V9h2Zm2 2v4m4-4v4m4-4v4"/><path d="M9 4h6M21 10h1v5h-1"/>',
 armor:'<path d="M12 2.8 20 6v6.1c0 4-4 7.2-8 9.1-4-1.9-8-5.1-8-9.1V6l8-3.2Z"/><path d="m8 12 2.5 2.5 5-5M7 7.5l5-2 5 2"/>',
 weight:'<path d="M5 8.5h14l2 11H3l2-11Z"/><path d="M9 8.5v-2a3 3 0 0 1 6 0v2m-5 4.5h4"/>',
 forge:'<path d="M3 20l2 1 10-11-3-3L2 18zM8 6l6-4 8 8-4 4z"/>',
 chassis:'<path d="M4 16H2v-6h4l3-5h7l3 5h3v6h-2m-6 0h-4M7 10h12M13 5v5"/><circle cx="7" cy="16" r="3"/><circle cx="17" cy="16" r="3"/>',
 home:'<circle cx="9" cy="7" r="3.5"/><path d="M2 20v-1a7 6 0 0 1 14 0v1ZM15 4a3.5 3.5 0 0 1 0 7m2 2q5 1 5 7h-3"/>'
}
glyphs.crew='<circle cx="12" cy="7" r="3"/><path d="M5 20v-3a7 7 0 0 1 14 0v3ZM3 11v6m18-6v6"/>'
const icon=id=>`<svg class="glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${glyphs[id==='gear'?'armor':id]}</svg>`
// Same-terrain comparison with a bare standard cart. The shared base
// speed of the surface cancels; match travel.tick's independent clamps.
const roads={shallow:'浅瀬',sand:'砂地',forest:'林床',snow:'雪原',road:'轍'}
const clampSpeed=n=>Math.min(2.5,Math.max(.22,n))
const surfaceSpeedPct=(p,key)=>pct(clampSpeed(p.speed)*clampSpeed(p.terrain[key]))
export function departureSpeeds(p){
  return Object.entries(roads).map(([key,label])=>({
    key,label,diff:surfaceSpeedPct(p,key)-100
  })).sort((a,b)=>b.diff-a.diff)
}
function departure(p){
  const all=departureSpeeds(p),best=all[0],worst=all[all.length-1]
  const wheels=CHASSIS[p.chassis].wheels
  const name=label=>all.filter(x=>x.diff===label.diff).length===4?'他':label.label
  const signed=n=>n===0?'±0%':(n>0?'+':'−')+Math.abs(n)+'%'
  const tag=(n,txt)=>`<b class="${n>0?'up':n<0?'down':''}">${txt} ${signed(n)}</b>`
  const line=best.diff===worst.diff?tag(best.diff,'全地形'):tag(best.diff,name(best))+tag(worst.diff,name(worst))
  const details=all.map(x=>x.label+' '+signed(x.diff)).join('、')
  const title='装甲なしの標準初号車と同じ地形での最高速を比較：'+details
  return `<div class="next-trip" role="group" aria-label="${wheels}輪、${title}" title="${title}">
    <span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 19a10 10 0 1 1 18 0H3ZM12 15l5-6M6 13H5M9 9 8 8M12 7V6"/><circle cx="12" cy="15" r="1.5"/></svg>${wheels}輪 <em><i>最高速・</i>初号車比</em></span>${line}</div>`
}
export function payloadSummary(base,p) {
  const free=p.payloadLimit-p.mass
  const delta=p.mass-base.mass
  const compared=delta!==0||base.payloadLimit!==p.payloadLimit
  const signed=n=>n===0?'±0':(n>0?'+':'−')+Math.abs(n)
  const remain=(free<0?'超過 '+(-free):'残り '+free)+'枠'
  const change=compared?'積載 '+signed(delta)+'枠':''
  return {free,delta,freeDelta:free-(base.payloadLimit-base.mass),compared,change,remain,
    warning:free<0?'装備不可':p.overload?'機動力低下':''}
}
const tabs={forge:'製作',gear:'装備',chassis:'車台',crew:'乗員',home:'みんな'}
const people={boy:'ぼく',grandpa:'じいちゃん',sister:'妹',friend:'幼なじみ',bot:'相棒'}
const nameOf=(p,compact=false)=>p?(compact?RECIPES[p.recipe].label.replace('の装甲',''):RECIPES[p.recipe].label)+' #'+pad(p.serial):'装甲なし'
const button=(action,label,{id='',cls='',selected,disabled=false,extra=''}={})=>
  `<button type="button" data-action="${action}" ${id?'data-id="'+id+'"':''} class="${cls}"
    ${disabled?'disabled':''} ${selected===undefined?'':'aria-pressed="'+selected+'"'} ${extra}>${label}</button>`
const note=(label,text)=>`<div class="note"><b>${label}</b><span>${text}</span></div>`
const title=(s,n='')=>`<div class="subhead"><h2>${s}</h2>${n?'<small>'+n+'</small>':''}</div>`
const costLabel=cost=>ids.filter(k=>cost[k]).map(k=>MATERIALS[k]+' ×'+cost[k]).join(' · ')
const missingMaterials=(cost,stock)=>ids.filter(k=>cost[k]>stock[k])
const recipeCaption=(cost,stock)=>{
  const missing=missingMaterials(cost,stock)
  return missing.length?'不足 '+missing.map(k=>MATERIALS[k]+'×'+(cost[k]-stock[k])).join('・'):costLabel(cost)
}
const usedGrades=source=>ids.filter(k=>source[k].length).map(k=>MATERIALS[k]+' '+source[k].map(g=>gradeName[g]).join('・')).join('　')
const craftableRecipes=s=>Object.keys(RECIPES).filter(recipe=>planCraft(s,{recipe}).ok)
const defaultRecipe=s=>{
  const ready=craftableRecipes(s)
  // Surface a new option the player can actually build, without touching stock.
  return ready.find(recipe=>!s.parts.some(p=>p.recipe===recipe))??ready[0]??'patch'
}
const canBuild=s=>Object.keys(RECIPES).some(recipe=>planCraft(s,{recipe}).ok)
const shelf=s=>s.parts.length&&!canBuild(s)?'gear':'forge'

// Keep this a hint, never a navigation change. The scrap marker and
// the rustling encounter are both on the first stretch beyond the pass.
function supplyHint(plan,stock) {
  if(!plan.cost)return note('不足',plan.reason)
  const missing=missingMaterials(plan.cost,stock)
  const deficit=missing.map(k=>MATERIALS[k]+' ×'+(plan.cost[k]-stock[k])).join(' ・ ')
  const shell=missing.includes('shell')
  const where=shell?'積み場手前のサビコロ':'風切峠の先、塩溜の積み場'
  return `<div class="supply" role="status">
    <div><b>不足</b><strong>${deficit}</strong></div>
    <div>${icon('pin')}<span>${where}</span><em>${shell?'小型を倒す':'戦闘不要'}</em></div>
  </div>`
}

function speak(s,who,extra) {
  const found=s.garage.includes('skiff'), made=s.parts.length, returned=s.returns
  const page={
    boy: [
      !returned?'じいちゃんの荷車と、ぼくの手押し車。二つ合わせたら、走った。まだ信じられない。':
        !made?'荷台が重い。こんなにうれしい重さ、初めてだ。':
        found?'昔の車台に乗る日も、初号車はここに置いておく。初めて帰ってこられた車だから。':
        '帰り道、遠くからうちの灯りが見えた。次は、もうひとつ向こうの坂まで。',
      '角を曲がると、妹が鍋をかき回す音がする。エンジンを止めて、ちょっとだけ聞いた。'
    ],
    grandpa:[
      !made?'鉄片なら二枚。殻を拾ったら一枚ずつでいい。熱合わせが難しけりゃ、わしが手を貸すぞ。':
        'いい出来だ。前の装甲も棚に置いてある。重さが気になったら、替えてみな。',
      '針の真ん中が金色だろう。三度、そこを狙うんだ。何周でも待っていいぞ。'
    ],
    sister:[
      s.ribbon?'赤いリボン、まだ結んでくれてるんだ。あれなら遠くからでもお兄ちゃんだってわかるよ。':
        'お兄ちゃん、帰ってくるときに見えるようにさ。わたしの赤いリボン、車に結んでいい？',
      '帰ってくるまで、玄関のランプは消さないよ。昨日みたいに、まっ暗になる前にね。'
    ],
    friend:[
      found?'六輪なら浅瀬を渡れそう。でも、木立の隙間ならあの四輪のほうが早いよ。':
        '崩れた町のほうで、六つ並んだタイヤを見たの。大きいのに見つかりそうなら、戻ってきて。',
      '坂の上で会おうって約束、まだ覚えてる？ 二人分の水筒、もう用意したよ。'
    ],
    bot:[
      returned?'ピ、ピッ。荷下ろし、かんりょう。帰還記録、'+returned+'回。':
        'ピッ。荷台、からっぽ。帰り道、きおく。ぼくもいっしょ。',
      'ピ……。工房の灯り、みつけた。充電しながら、つぎの出発を待っています。'
    ]
  }
  return page[who][extra?1:0]
}

// Use on interaction only. The caller pauses the world and supplies an empty
// div with a finite width and height. All input and styles stay inside it.
// The workshop opens from the underground refuge and always returns to its hall.
// Keep the exit label explicit about that real destination.
export function workshopExitLabel({returnToHall=false,shelfExit=false,previewExit=false}={}){
  return returnToHall?(shelfExit?'装備せず灯の広間へ':previewExit?'変更せず灯の広間へ':'灯の広間へ戻る')
    :shelfExit?'装備せず出発':previewExit?'変更せず出発':'出発　↗'
}
// Inline menu exits follow the same destination as the header exit. Keep the
// existing surface wording, and only name the hall when it is the real return.
export function workshopInlineExitLabel(surfaceLabel,returnToHall=false){
  return returnToHall?'灯の広間へ戻る':surfaceLabel
}
export function mountWorkshop(container,{state=createWorkshop(),returnToHall=false,newChassis=null,returnSummary=null,onChange=()=>{},onLeave=()=>{},onBeat=()=>{},storageWarning=false,backupWarning=()=>"",getStorageConflict=()=>'',fieldArmor=()=>false,fieldFit=()=>({ok:true}),clearFieldArmor=()=>true,fieldPacked=()=>false,fieldPackedActive=()=>false,packField=()=>{return false}}={}) {
  if (!validWorkshop(state)) throw TypeError('Invalid workshop state')
  const doc=container.ownerDocument,win=doc.defaultView
  const shadow=container.shadowRoot||container.attachShadow({mode:'open'})
  if (shadow.childNodes.length) throw Error('Workshop container is occupied')
  const link=doc.createElement('link')
  link.rel='stylesheet'; link.href=styleURL
  const panel=doc.createElement('section')
  panel.className='workshop'; panel.tabIndex=-1; panel.lang='ja'
  panel.setAttribute('role','dialog')
  panel.setAttribute('aria-label','隠れ町の工房')
  const oldFocus=doc.activeElement
  const live=doc.createElement('div')
  live.className='sr'; live.setAttribute('aria-live','polite'); live.setAttribute('aria-atomic','true')
  shadow.append(link,panel,live)
  let dead=false, frame=0, armTimer=0, phase='menu',tab=shelf(state),recipe=defaultRecipe(state)
  let level='high',coil=false,who='grandpa',extra=false
  let resultScreen=null
  let crewChassis=state.equipped.chassis,crewSeat=null,crewSelected=null
  const crewChassisNames=Object.fromEntries(Object.entries(CHASSIS).map(([k,v])=>[k,v.label]))
  let chosen=state.equipped.armor, chassis=state.equipped.chassis, engineTrial=null
  let preview=null,mode='manual',hits=[],feedback=[],started=0,held=null,notice='',problem=storageWarning,conflict=getStorageConflict()
  let fresh=newChassis==='skiff'&&state.equipped.chassis!=='skiff'&&state.garage.includes('skiff')
  const events=new win.AbortController()
  const options=()=>({recipe,quality:level,coil})
  const selectedPart=()=>state.parts.find(p=>p.id===chosen)
  const now=()=>win.performance.now()
  const pointerAt=t=>hits.length%2?1-heatPosition(t-started):heatPosition(t-started)
  // Score the mark the player actually saw. Do not move it between pressing
  // and releasing. An interrupted press is discarded, never a free strike.
  // Audio is optional: a rejected audio session must never swallow a strike.
  const cue=type=>{try{onBeat(type)}catch{}}
  let drawn=0,direction=1,paused=false
  const pauseHeat=()=>{
    held=null
    if(phase!=='heat'||paused) return
    paused=true;cue('stop')
    if(frame) win.cancelAnimationFrame(frame)
    frame=0
  }
  const resumeHeat=()=>{
    if(dead||!paused||phase!=='heat'||doc.hidden) return
    paused=false
    // Keep completed strikes; give the player a full pass on returning.
    started=now()
    render('[data-action="hit"]')
  }
  const signal={signal:events.signal}
  doc.addEventListener('visibilitychange',()=>doc.hidden?pauseHeat():resumeHeat(),signal)
  win.addEventListener('blur',pauseHeat,signal)
  win.addEventListener('focus',resumeHeat,signal)
  win.addEventListener('pagehide',pauseHeat,signal)
  win.addEventListener('pageshow',resumeHeat,signal)
  const reset=()=>{
    cue('stop')
    if (frame) win.cancelAnimationFrame(frame)
    if (armTimer) win.clearTimeout(armTimer)
    armTimer=0;paused=false
    frame=0; held=null; phase='menu'; hits=[]; feedback=[]; preview=null; engineTrial=null
  }
  let fitted=false, redirectedTap=null
  function commit(next,msg) {
    fitted=next.equipped!==state.equipped
    if (next!==state) {
      state=next
      try { problem=onChange(state,rideProfile(state))===false } catch { problem=true }
    }
    notice=msg||''
    live.textContent=notice
  }
  function shopFit(proposal){
    const normal=loadoutStatus(state,proposal);
    if(!normal.ok||!fieldArmor())return normal;
    const carried=fieldFit(state,proposal);
    return {...normal,...carried};
  }
  function profileForPreview(){
    // An overweight loadout cannot be committed. Preview it without calling
    // equip/switchChassis, which would silently return the old profile.
    const trial=tab==='gear'?{armor:chosen}:tab==='chassis'?(engineTrial?{engine:engineTrial}:{chassis}):{}
    return rideProfile({...state,equipped:{...state.equipped,...trial}})
  }
  function inventory() {
    return `<div class="stores">${ids.map(k=>`<div data-stock="${k}"><span>${MATERIALS[k]}</span><b>${state.inventory[k]}</b></div>`).join('')}</div>`
  }
  function stats(base,p,isPreview) {
    const pairs=[['耐久',base.maxHp,p.maxHp]]
    // Armor doesn't change engine output. Show the equipped-vs-trial
    // road top speed next to durability only on the armor comparison.
    if(tab==='gear')pairs.push(['轍速度',surfaceSpeedPct(base,'road'),surfaceSpeedPct(p,'road')])
    pairs.push(['加速',pct(base.accel),pct(p.accel)],['旋回',pct(base.turn),pct(p.turn)],['浅瀬',pct(base.terrain.shallow*base.speed),pct(p.terrain.shallow*p.speed)])
    if(tab!=='gear')pairs.push(['出力',base.enginePower,p.enginePower])
    const cells=pairs.map(([k,a,b])=>{
      const delta=b-a
      return `<div><span>${k}</span><b>${isPreview?`<s>${a}</s><i>→</i>`:''}${b}</b>${isPreview?`<small class="${delta===0?'':delta>0?'up':'down'}">${delta===0?'同じ':(delta>0?'+':'−')+Math.abs(delta)}</small>`:''}</div>`
    })
    return `<div class="stats${isPreview?' compared':''}">${cells.join('')}</div>`
  }
  // Compare the fitted loadout with the current one. Both the load change
  // and the remaining slots use the same unit, including the zero boundary.
  function payload(base,p) {
    const s=payloadSummary(base,p)
    const before=s.compared
    const label=[s.warning,s.change,s.remain].filter(Boolean).join(' ')
    return `<div data-payload class="payload ${s.free<0?'danger':p.overload?'heavy':''}">
      <span>${icon('weight')}装備重量</span><b>${before?`<s>${base.mass}/${base.payloadLimit}</s> → `:''}${p.mass}/${p.payloadLimit}</b>
      <i aria-hidden="true" style="--used:${Math.min(100,p.mass/p.payloadLimit*100)}%;--soft:${p.capacity/p.payloadLimit*100}%"></i>
      <strong>${label}</strong></div>`
  }
  const recipeNote=()=>{
    const {engineMass,limit}=loadoutStatus(state)
    // A new armor replaces the old one. Keep the base estimate independent of future traits.
    const nominal=RECIPES[recipe].mass+engineMass
    const warn=nominal>limit&&planCraft(state,options()).ok
    const caption=warn?`基本重量なら上限超過（${nominal}/${limit}）`:RECIPES[recipe].blurb
    return `<div class="explain"><strong${warn?' class="down"':''}>${caption}</strong><span>基本重量 継ぎ板${RECIPES.patch.mass}・鉄殻${RECIPES.shell.mass}／素材は積載と別枠</span></div>`
  }
  function forgeMenu() {
    const plan=planCraft(state,options())
    // The added coil is also one of the materials averaged into the armor.
    const gradeDelta=coil&&plan.ok?plan.grade-planCraft(state,{...options(),coil:false}).grade:0
    const gradeHint=gradeDelta?'<wbr><span style="white-space:nowrap">・素材品質 '+(gradeDelta>0?'↑':'↓')+'</span>':''
    const mixed=ids.some(k=>plan.cost?.[k] && state.grades[k].filter(Boolean).length>1)
    return `${inventory()}
      <div class="recipes">${Object.entries(RECIPES).map(([id,r])=>button('recipe',
        `<b>${r.label}</b><span>${recipe===id?costLabel(r.cost):recipeCaption(r.cost,state.inventory)}</span>`,{id,selected:recipe===id})).join('')}</div>
      ${recipeNote()}
      ${plan.ok&&(mixed||state.inventory.coil)?`<div class="inline">
       ${mixed?button('quality',level==='high'?'上物から使う ⇄':'並から使う ⇄',{cls:'soft'}):''}
       ${state.inventory.coil?button('coil',coil?'✓ 導線束で旋回補助':'＋ 導線束で旋回補助',{selected:coil,cls:'soft'}):''}
      </div>`:''}
      ${plan.ok ? `<div class="source"><b>使用</b> ${usedGrades(plan.source)}${coil?'　旋回 +8%'+gradeHint:''}</div>
        <div class="actions">${button('start','熱合わせを始める',{cls:'primary'})}${button('auto','おまかせ 70点')}</div>`:
        `${supplyHint(plan,state.inventory)}
        ${!canBuild(state)?button('leave',workshopInlineExitLabel('拾いに出る　→',returnToHall),{cls:'primary full'}):button('available','手持ちで作れる装甲へ',{cls:'full'})}`}
    `
  }
  function heatGame() {
    const points=hits.map(hitPoints)
    const grade=mode==='auto'?70:heatingScore(hits)
    const beats=`<div class="beats">${[0,1,2].map(i=>`<span class="${points[i]===20?'perfect':i===hits.length?'waiting':''}">${['一','二','三'][i]}打　${points[i]?('+'+points[i]+feedback[i]):i===hits.length?'次':'…'}</span>`).join('')}</div>`
    return `${title(RECIPES[recipe].label,phase==='heat'?'熱合わせ　'+hits.length+' / 3':'最終確認')}
    ${phase==='heat'?`<p id="beat-help">金色で叩くと＋20。何周待ってもOK。</p>
      <div class="meter" aria-hidden="true">
        ${[4,9,15,20,15,9,4].map(n=>`<span>+${n}</span>`).join('')}<i class="sweep"></i>
      </div>
      ${beats}
      ${button('hit',icon('forge')+'叩く　'+(hits.length+1)+' / 3',{cls:'primary full hit',extra:'aria-describedby="beat-help" aria-keyshortcuts="Space Enter"'})}
      <div class="actions quiet">${button('back','戻る')+button('auto','おまかせ 70点')}</div>`:
      `<div class="score"><strong>${grade}</strong><span>／ 100<br>${mode==='auto'?'じいちゃん仕上げ':grade>=95?'会心の三打':grade>=75?'いい仕上がり':'素朴な仕上がり'}</span></div>
      ${mode==='manual'?`<div class="recap">基本40点 ${points.map((n,i)=>'＋'+n+feedback[i]).join(' ')} ＝ ${grade}点</div>`:''}
      <p>使う素材：${usedGrades(preview.source)}<br>
        <span data-review-stock>在庫：${ids.filter(k=>preview.cost[k]).map(k=>MATERIALS[k]+' '+state.inventory[k]+'→'+(state.inventory[k]-preview.cost[k])).join('　')}</span><br>
        仕上げるまで消費しない。装備はそのまま。</p>
      ${button('finish','この出来で仕上げる',{cls:'primary full'})}
      <div class="actions quiet">${button('back','戻る')+button('start','無料でやり直す')}</div>`}`
  }
  function makerPlate(part){
    const a=armorStamp(part)
    return `<div class="make-stamp" data-model="${a.model}">
      <svg aria-hidden="true" viewBox="0 0 24 24">${a.mark}</svg>
      <div><b>${a.name}式</b><span>${a.shape}${part.coil?'・銅線付き':''}</span></div>
      <code>${a.model}<br>#${a.serial}</code>
    </div>`
  }
  function shelfLabel(part) {
    const current=state.equipped.armor===(part?.id||'bare');
    const status=part&&fieldPacked(part.id)?'車載予備 ':current?'装備中 ':'';
    if(!part)return current&&state.parts.length===1?'装甲なし':status+'装甲なし';
    const family=part.recipe==='patch'?'継ぎ板':'鉄殻';
    // Native select values can clip. Reserve its leading space for the
    // equipped state and the number that matches the plate on the model.
    return status+'#'+pad(part.serial)+' 耐久+'+part.hp+' '+family+' · '+TRAITS[part.trait].label;
  }
  function gearMenu() {
    const part=selectedPart(),done=phase==='result',current=state.equipped.armor===chosen&&!fieldArmor(),fit=loadoutStatus(state,{armor:chosen})
    const canResume=!done&&current&&chosen==='bare'&&state.parts.length===1&&!fieldPacked(state.parts[0].id)
    const packed=part&&fieldPacked(part.id),canPack=!done&&part&&state.equipped.armor!==chosen
    if (!state.parts.length&&!fieldArmor()) return `${title('装甲の棚')+note('空き','まだ装甲がない。新しく作ったものは、ここに残る。')}${button('tab','製作へ',{id:'forge',cls:'full'})}`
    return `${done?title('装甲ができた！','棚に保管済み'):`<label class="picker">装甲<select aria-label="試着する装甲">${[...state.parts].reverse().concat(null).map(p=>`<option value="${p?.id||'bare'}" ${(p?.id||'bare')===chosen?'selected':''}>${shelfLabel(p)}</option>`).join('')}</select></label>`}
      ${part?`<div class="part">
        ${makerPlate(part)}\n        <div class="spec"><b>単体耐久 +${part.hp}</b><span>重さ ${part.mass}</span><span>出来 ${part.score}点</span></div>
        ${note(TRAITS[part.trait].label,TRAITS[part.trait].bonus+(part.coil?'・導線束で旋回 +8%':''))}
        </div>`:
        note('身軽','装甲を外すと、初めの軽さに戻る。外した装甲は棚に残る。')}
      <div class="actions">
      ${button('equip',packed?'車載予備':canResume?'未装備':current?'装備中':part?'装備する':'装甲を外す',{cls:'primary',disabled:!!packed||current||!fit.ok})}

      ${done?button('store','装備せず保管'):canResume?button('resume-fit','作った装甲を試着'):current?button('leave',workshopInlineExitLabel('出発する　→',returnToHall)):button('revert','変更せず戻る')}</div>
      ${canPack?button('field-pack',packed?(fieldPackedActive(chosen)?'現地装備を外してから戻す':'車から棚に戻す'):'車に積む',{disabled:packed&&fieldPackedActive(chosen)}):''}
      ${part?`<details class="breakdown"><summary>素材と性能の内訳</summary>
        <p>${usedGrades(part.source)}</p><p>素材 ×${part.factors.material}　出来 ×${part.factors.workmanship}　特性 ×${part.factors.luck}</p>
        <p>工房の型式は古い設計を参考にした印。帯と銘板は工房で確認できる。追加の性能補正はない。</p>
        <p>積載は装甲とエンジンの合計。回収した素材は別枠。</p>
        <p>加速・旋回・轍速度・浅瀬は装甲なしの標準初号車が100。速度は同じ地形での最高速比。</p></details>`:''}`
  }

  const baseEngine=()=>state.equipped.engine??'stock';
  function chassisMenu() {
    if(engineTrial) {
      const fit=shopFit({engine:engineTrial})
      return `${title(icon('engine')+'エンジンの比較')}
        <div class="actions">${button('engine-cancel','変更せず戻る')}
        ${button('engine-confirm','装着する',{cls:'primary',disabled:true,extra:fit.ok?'data-can-fit':''})}</div>`
    }
    const found=state.garage.includes('skiff'),current=chassis===state.equipped.chassis
    const c=CHASSIS[chassis], p=profileForPreview(),fit=shopFit({chassis})
    const engines=Object.entries(ENGINE_TYPES).map(([id,e])=>{
      const offer=shopFit({engine:id});
      return button('engine',`<b>${e.label}</b><span>出力 ${e.power}　積載 ${offer.load}/${offer.limit}${offer.ok?'':' 上限超過'}</span>`,
        {id,selected:baseEngine()===id,disabled:!offer.ok});
    }).join('');
    const candidates=Object.entries(CHASSIS).map(([id,v])=>{
      const locked=!state.garage.includes(id);
      const trial=rideProfile({...state,equipped:{...state.equipped,chassis:id}});
      const shallow=surfaceSpeedPct(trial,'shallow'),forest=surfaceSpeedPct(trial,'forest');
      const titleText=locked?'':` title="積載上限 ${trial.payloadLimit}。同じ地形での最高速を装甲なしの標準初号車と比較：浅瀬 ${shallow}%、森 ${forest}%。"`;
      const line=locked?'未発掘':`${v.wheels}輪 · 積載上限${trial.payloadLimit}<br>浅瀬${shallow}%・森${forest}%`;
      return button('chassis',`<b>${v.label}</b><span>${line}</span>`,
        {id,selected:id===chassis,disabled:locked,extra:titleText});
    }).join('');
    return `<div class="recipes">${candidates}</div>
      <p>${c.blurb}</p>
      ${!fit.ok?note('載せ替え不可','先に装甲またはエンジンを軽くして。 負荷 '+fit.load+'／'+fit.limit):''}
      ${found?button('switch',current?'使用中':'この車台に乗り換える',{disabled:current||!fit.ok,cls:'primary full'}):button('leave',workshopInlineExitLabel('探しに出る　→',returnToHall),{cls:'primary full'})}
      ${title(icon('engine')+'エンジン','選ぶと性能を比較')}
      <div class="recipes">${engines}</div>
      ${note('やりくり','出力は走行用。軽量機は積載枠＋1。重トルク機は重さ＋2、浅瀬や雪に強い。速度計は装甲なしの標準初号車と同じ地形での最高速比。')}
      <div class="road">舗装 ${pct(p.speed)}　砂 ${pct(p.speed*p.terrain.sand)}　雪 ${pct(p.speed*p.terrain.snow)}　森 ${pct(p.speed*p.terrain.forest)}</div>
      ${title('前面装備','小型モンスターへの体当たり')}
      <div class="recipes">${Object.entries(FRONT_KITS).map(([id,f])=>button('front-kit',`<b>${f.label}</b><span>${f.detail}</span>`,{id,selected:id===(state.equipped.front??'none'),disabled:id===(state.equipped.front??'none')})).join('')}</div>
      ${found?note('保管','今の装甲を載せ替える。元の車台もここに残る。'):note('手がかり','旧荷継場で古い車台を発掘して、工房へ持ち帰ろう。')}
    `
  }
  function homeMenu(){
    return `<div class="people">${Object.entries(people).map(([id,label])=>button('talk',label,{id,selected:id===who})).join('')}</div>
      <div class="story"><small>${who==='boy'?'ぼくの手帳':who==='bot'?'相棒　／　充電中':people[who]}</small><p>${speak(state,who,extra)}</p></div>
      <div class="actions">${button('next',extra?'もう一度':'つづき')}
      ${who==='sister'?button('ribbon',state.ribbon?'リボンを外す':'リボンを結ぶ',{cls:'primary'}):''}
      ${who==='grandpa'?button('tab','教わって作る',{id:'forge',cls:'primary'}):''}
      ${who==='friend'?button('tab','車台を調べる',{id:'chassis',cls:'primary'}):''}
      ${who==='bot'?button('tab','工房の在庫を見る',{id:'forge',cls:'primary'}):''}
      ${who==='boy'?button('leave',workshopInlineExitLabel('出発する　→',returnToHall),{cls:'primary'}):''}</div>`
  }
  function render(focus,previousFit=null) {
    if (dead) return
    if(frame) win.cancelAnimationFrame(frame)
    frame=0
    const base=rideProfile(state),p=profileForPreview()
    const enginePreview=tab==='chassis'&&!!engineTrial
    const isPreview=p.armorId!==base.armorId||p.chassis!==base.chassis||enginePreview
    const previewExit=phase==='menu'&&isPreview
    const shelfExit=phase==='result'&&tab==='gear'&&isPreview
    const previous=tab==='chassis'?CHASSIS[base.chassis].label:nameOf(state.parts.find(a=>a.id===base.armorId),true)
    const d=state.lastDelivery
    const overLimit=p.mass>p.payloadLimit
    const fittingEngine=overLimit&&tab==='gear'&&Object.keys(ENGINE_TYPES).find(engine=>
      engine!==base.engine&&loadoutStatus(state,{engine}).ok&&loadoutStatus(state,{engine,armor:p.armorId}).ok)
    const suggestedLoad=fittingEngine&&loadoutStatus(state,{engine:fittingEngine,armor:p.armorId})
    const hint=overLimit?(suggestedLoad
      ?`試着のみ。「車台」で${ENGINE_TYPES[fittingEngine].label}に替えると装備可（${suggestedLoad.load}/${suggestedLoad.limit}）。`
      :'積載上限を超えるため、試着のみ。装甲かエンジンを軽くしよう。'):
      enginePreview?`${ENGINE_TYPES[base.engine].label} → ${ENGINE_TYPES[p.engine].label}（まだ未装着）`:
      isPreview?(tab==='chassis'?`${previous}　${CHASSIS[base.chassis].wheels}輪 → ${CHASSIS[p.chassis].wheels}輪　${p.chassis==='skiff'?'幅広':'小回り'}`:'現在：'+previous+'　→　'+nameOf(state.parts.find(x=>x.id===p.armorId),true)):(notice||(tab==='forge'&&phase==='menu'&&!planCraft(state,options()).ok?
      (canBuild(state)?'じいちゃん「今ある材料で作れる装甲もあるぞ」':
       !state.returns?'じいちゃん「前進長押しで自動回収。帰りは切り返し」':'じいちゃん「拾った物は工房に持ち帰ってくれよ」'):
      !state.returns?'じいちゃん「前進を押したまま、積み場の鉄片を拾いに行きな」':
      !state.parts.length&&tab==='forge'&&canBuild(state)?'3回叩くか「おまかせ」。仕上げたら装備しよう。':
      d?.chassis&&base.chassis==='cart'&&tab!=='chassis'?'渡り車は登録済み。「車台」でいつでも選べる。':
      tab==='home'?'みんなが帰りを待っていた。':

      p.overload?'車台の目安を超えている。加速と旋回が鈍る。':
      '工房では、前の装甲を残したまま何度でも載せ替えられる。'))
    // This replaces one hint only for a confirmed fit. Never overwrite
    // storage warnings, a pending trial, the intro, or a recipe prompt.
    const ready=phase==='menu'&&!isPreview&&!problem&&state.returns>0&&
      (tab==='chassis'||(tab==='gear'&&state.parts.length>0))&&
      (!notice||fitted)
    const backupMessage=backupWarning();
    const contents=(phase==='heat'||phase==='review')?heatGame():
      (phase==='result'||tab==='gear')?gearMenu():tab==='forge'?forgeMenu():tab==='chassis'?chassisMenu():tab==='crew'?crewMenu(state,{chassis:crewChassis,seat:crewSeat,selected:crewSelected,button,chassisNames:crewChassisNames,armor:p.armor}):homeMenu()
    if(phase!=='heat'&&tab!=='crew')panel.scrollTop=0
    const oldY=panel.querySelector('.controls')?.scrollTop||0
    panel.dataset.phase=phase;panel.dataset.preview=String(isPreview);panel.dataset.tab=tab;panel.toggleAttribute('data-engine-trial',enginePreview)
    panel.innerHTML=`<div class="board">
      <header><div class="sign"><i></i><div><small>鉄喰いの港　／　帰還 ${pad(state.returns)}</small><h1>隠れ町の工房</h1></div></div>
        ${button('leave',workshopExitLabel({returnToHall,shelfExit,previewExit}),{cls:(shelfExit||previewExit)?'exit preview-exit':'exit'})}</header>
      <div class="split">
        <div class="stage">
          <div class="art">${garageArt(p,{stamp:armorStamp(state.parts.find(a=>a.id===p.armorId)),active:tab==='home'||phase==='result'})}</div>
          <div class="label"><span>${enginePreview?'比較中':isPreview?'試着':'使用中'}</span>
            <b>${CHASSIS[p.chassis].label}</b><em>${nameOf(state.parts.find(a=>a.id===p.armorId))}</em></div>
          ${stats(previousFit??base,p,isPreview||!!previousFit)}
          ${payload(base,p)}
          ${tab==='forge'&&phase==='menu'?recipeNote():''}
          <div class="notice ${problem||conflict||backupMessage?'warning':''}"${conflict||backupMessage?' role="alert"':''}>${conflict|| (problem?'端末に保存できません。再読み込みすると未保存の変更が失われます。':backupMessage||(fieldArmor()&&!isPreview?'現地装備中。上は町で登録した装備。':ready?departure(base):hint))}</div>
        </div>
        <div class="desk">
          <nav aria-label="工房メニュー">${Object.entries(tabs).map(([id,label])=>button('tab',icon(id)+label+
              (id==='chassis'&&fresh?'<small class="new-chassis-tag">新：渡り車</small>':''),
              {id,selected:phase==='result'?id==='gear':id===tab})).join('')}</nav>
          <div class="controls" tabindex="-1">${contents}</div>
        </div>
      </div>
    </div>`
    if(tab==='crew'){const controls=panel.querySelector('.controls');if(controls)controls.scrollTop=oldY}
    if (phase==='heat') {
      const needle=panel.querySelector('.sweep')
      const meter=needle.parentElement
      let inGold=false
      const step=()=>{
        if (dead||phase!=='heat'||paused) return
        const time=now()
        drawn=held?.position??Math.round(pointerAt(time)*10000)/10000
        direction=held?.direction??heatDirection(time-started)*(hits.length%2?-1:1)
        needle.style.left=(drawn*100)+'%'
        const gold=hitPoints(drawn)===20
        meter.classList.toggle('bull',gold)
        // Follow the painted sweep, not a second timer. One cue per crossing.
        if(gold&&!inGold&&!held&&!doc.hidden) cue('ready')
        inGold=gold
        frame=win.requestAnimationFrame(step)
      }
      step()
      panel.querySelector('.controls').scrollTop=oldY
    }
    // The strike and confirmation share a thumb zone on small phones. Do not
    // let an extra tap spend stock while the player is still striking.
    if(phase==='review'&&mode==='manual'){
      const finish=panel.querySelector('[data-action="finish"]')
      finish.disabled=true
      armTimer=win.setTimeout(()=>{armTimer=0;if(!dead&&phase==='review')finish.disabled=false},260)
    }
    const engineConfirm=panel.querySelector('[data-action="engine-confirm"][data-can-fit]')
    if(engineConfirm) {
      // Don't let a second tap at the old option coordinates confirm a change.
      armTimer=win.setTimeout(()=>{armTimer=0;if(!dead&&engineConfirm.isConnected)engineConfirm.disabled=false},260)
    }
    if(focus){
      const el=panel.querySelector(focus)
      el?.focus({preventScroll:true})
      if(el && ['hit','equip','finish','engine-','data-action="engine"'].some(k=>focus.includes(k))) {
        const box=panel.querySelector('.controls')
        const r=el.getBoundingClientRect(),view=box.getBoundingClientRect()
        if(r.bottom>view.bottom) box.scrollTop+=r.bottom-view.bottom+8
        if(el.getBoundingClientRect().bottom>panel.getBoundingClientRect().bottom)panel.scrollTop+=el.getBoundingClientRect().bottom-panel.getBoundingClientRect().bottom+12
      }
    }
  }
  function chooseTab(id) {
    reset()
    if(!Object.hasOwn(tabs,id))return
    tab=id;notice=''
    if(id==='crew'){crewChassis=state.equipped.chassis;crewSeat=null;crewSelected=null}
    chosen=state.equipped.armor
    chassis=state.equipped.chassis
    if(tab==='forge'&&!planCraft(state,options()).ok){recipe=defaultRecipe(state);coil=false}
  }
  function begin(auto) {
    const plan=planCraft(state,options())
    if(!plan.ok){notice=plan.reason;return}
    if(!auto) cue('start')
    paused=false;preview=plan;mode=auto?'auto':'manual';hits=[];feedback=[];held=null
    started=now();phase=auto?'review':'heat'; notice='仕上げるまでは、素材を消費しない。'
  }
  function act(action,id,el) {
    if(dead) return
    if(action!=='leave'){
      setStorageConflict(getStorageConflict())
      if(conflict)return
    }
    fitted=false
    let focus,previousFit
    if(action==='leave') {
      reset()
      onLeave(state,rideProfile(state))
      if(!dead)render()
      return
    }
    switch(action) {
      case 'tab':
        // The already selected tab is not an implicit restart or rejection of a score.
        if(id===tab&&(phase==='heat'||phase==='review')) return
        chooseTab(id)
        if(id==='chassis'&&fresh){chassis='skiff';fresh=false}
        focus='[data-action="tab"][data-id="'+id+'"]'; break
      case 'crew-chassis':
        if(tab!=='crew'||!state.garage.includes(id))return
        crewChassis=id;crewSeat=null;crewSelected=null
        focus='[data-action="crew-chassis"][data-id="'+id+'"]';break
      case 'crew-seat':
        if(tab!=='crew'||!CREW_SEATS[crewChassis].includes(id))return
        crewSeat=id;crewSelected=crewFor(state,crewChassis)[id]
        focus='[data-action="crew-seat"][data-id="'+id+'"]';break
      case 'crew-pick':
        if(tab!=='crew'||!crewSeat||(id!=='none'&&!Object.hasOwn(CREW_ROSTER,id)))return
        crewSelected=id==='none'?null:id
        focus='[data-action="crew-pick"][data-id="'+id+'"]';break
      case 'crew-confirm': {
        if(tab!=='crew')return
        const next=assignCrew(state,crewChassis,crewSeat,crewSelected)
        if(next===state)return
        commit(next,'乗員を編成した。')
        focus='[data-action="crew-seat"][data-id="'+crewSeat+'"]'
        break
      }
      case 'recipe': recipe=id; notice=''; break
      case 'quality': level=level==='high'?'low':'high';break
      case 'available': recipe=defaultRecipe(state); coil=false; break
      case 'coil': coil=!coil; break
      case 'start': begin(false); focus='[data-action="hit"]'; break
      case 'auto': begin(true);focus='[data-action="finish"]';break
      case 'back': reset(); notice='素材は使わずに戻した。';focus='[data-action="start"]';break
      case 'hit': {
        if (phase!=='heat' || hits.length>=3 || paused || doc.hidden) return
        const press=held?.el===el?held:null
        const position=press?.position??drawn
        const moving=press?.direction??direction
        held=null
        const points=hitPoints(position)
        const hint=points===20?'芯':(position-.5)*moving<0?'早':'遅'
        hits.push(position);feedback.push(hint)
        cue(points===20?'perfect':'strike')
        if (hits.length===3) {
          phase='review'; focus='.controls'
        } else {
          // Alternate entry sides. Three taps on the same gold crossing cannot all score.
          started=now()
          focus='[data-action="hit"]'
        }
        live.textContent=hits.length+'打、'+points+'点、'+(hint==='芯'?'ぴったり':hint+'め')+'。'+(hits.length===3?'合計'+heatingScore(hits)+'点。':'')
        break
      }
      case 'finish': {
        if(phase!=='review'||!preview) return
        const out=forge(state,{...options(),mode,hits,revision:preview.revision})
        if(!out.ok){reset();notice=out.reason;break}
        reset()
        chosen=out.part.id;phase='result';tab='gear';coil=false
        commit(out.state,'試着中。「装備する」で車に取り付けよう。')
        focus='[data-action="equip"]'
        break
      }
      case 'equip':
        if(fieldPacked(chosen)||!loadoutStatus(state,{armor:chosen}).ok)return
        if(fieldArmor()&&!clearFieldArmor()){problem=true;notice='現地装備の変更を保存できません。';break}
        // The first confirmed frame retains the exact same deltas as the
        // fitting. No timer or save data: the next selection compares anew.
        previousFit=rideProfile(state)
        commit(equip(state,chosen),chosen==='bare'?'装甲を外した。いつでも棚から戻せる。':'装備した。次は地図を開いて、好きな町へ。')
        reset();tab='gear';focus='[data-action="leave"]'; break
      case 'store': reset();tab='gear';chosen=state.equipped.armor;notice='装備はそのまま。新しい装甲は棚にしまった。';focus='select';break
      case 'field-pack':
        if(!selectedPart()||chosen===state.equipped.armor||fieldPackedActive(chosen))return
        if(!packField(chosen,!fieldPacked(chosen)))problem=true
        focus='[data-action="field-pack"]';break
      case 'resume-fit':
        if(phase!=='menu'||tab!=='gear'||chosen!=='bare'||state.equipped.armor!=='bare'||state.parts.length!==1||fieldPacked(state.parts[0].id)) return
        chosen=state.parts[0].id;notice=''
        // Repeated Enter must never commit a preview.
        focus='[data-action="revert"]';break
      case 'revert': chosen=state.equipped.armor; notice=''; focus='select'; break
      case 'chassis': chassis=id; notice='';break
      case 'engine':
        if(id===baseEngine()||!Object.hasOwn(ENGINE_TYPES,id)||!shopFit({engine:id}).ok) return
        reset()
        chassis=state.equipped.chassis;engineTrial=id;notice=''
        focus='[data-action="engine-cancel"]'
        break
      case 'engine-cancel':
        reset();notice=''
        focus='[data-action="engine"][data-id="'+baseEngine()+'"]'
        break
      case 'engine-confirm': {
        if(!engineTrial||!shopFit({engine:engineTrial}).ok) return
        previousFit=rideProfile(state)
        const next=switchEngine(state,engineTrial)
        if(next===state) return
        reset()
        commit(next,'エンジンを載せ替えた。')
        focus='[data-action="engine"][data-id="'+baseEngine()+'"]'
        break
      }
      case 'front-kit': {
        const next=switchFrontKit(state,id);if(next===state)return;
        commit(next,FRONT_KITS[id].label+'に切り替えた。');
        focus='[data-action="front-kit"]:not([disabled])';break;
      }
      case 'switch':
        if(!shopFit({chassis}).ok)return
        commit(switchChassis(state,chassis),'乗り換えた。前の車台も車庫に残っている。')
        focus='[data-action="leave"]'; break
      case 'talk': who=id; extra=false;notice=''; break
      case 'next': extra=!extra;break
      case 'ribbon': commit(tieRibbon(state,!state.ribbon),state.ribbon?'赤いリボンは妹に預けた。':'工房の目印。赤いリボンを結んだ。');extra=false;break
      default:return
    }
    if(!focus && el?.matches(':focus-visible')) focus='[data-action="'+action+'"]'+(id?'[data-id="'+id+'"]':'')
    render(focus,fitted?previousFit:null)
  }
  // Open details can initially expand below the viewport. Reveal only the
  // first material line, leaving native disclosure and the later scroll intact.
  panel.addEventListener('toggle',e=>{
    if(e.target.matches('details.breakdown[open]'))
      e.target.querySelector('p')?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'})
  },{capture:true,signal:events.signal})
  const listen=(type,fn)=>panel.addEventListener(type,fn,{signal:events.signal})
  let secondExit=null, seatTap=null
  const headerExit=e=>phase==='menu'&&state.returns>0&&e.target.closest('header button.exit')
  const inExit=(button,x,y)=>{
    const r=button.getBoundingClientRect()
    return x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom
  }
  for(const event of ['pointerdown','pointerup','pointermove','pointercancel','mousedown','mouseup','touchstart','touchmove','touchend','wheel','keyup','keypress']){
    listen(event,e=>{
      e.stopPropagation()
      // Mobile browser click adjustment can send the synthetic click to the
      // diagram instead of the transformed button. Accept only an original
      // single touch that starts and ends inside the same seat, without drag.
      if(event==='touchstart'){
        const target=tab==='crew'?e.target.closest('button.crew-pin'):null
        const point=e.changedTouches[0]
        seatTap=target&&e.touches.length===1&&inExit(target,point.clientX,point.clientY)
          ?{target,id:point.identifier,x:point.clientX,y:point.clientY}:null
      }
      if(event==='touchmove'&&seatTap){
        const point=Array.from(e.changedTouches).find(t=>t.identifier===seatTap.id)
        if(e.touches.length!==1||point&&Math.hypot(point.clientX-seatTap.x,point.clientY-seatTap.y)>10)seatTap=null
      }
      if(event==='pointercancel'&&e.pointerType==='touch')seatTap=null
      if(event==='touchend'&&seatTap){
        const {target,id,x,y}=seatTap,point=e.changedTouches[0]
        seatTap=null
        if(e.cancelable&&e.touches.length===0&&e.changedTouches.length===1&&point.identifier===id
            &&target.isConnected&&!target.disabled&&inExit(target,point.clientX,point.clientY)
            &&Math.hypot(point.clientX-x,point.clientY-y)<=10){
          e.preventDefault()
          target.click()
          return
        }
      }
      // Returning with the old accelerator thumb still down makes a valid
      // departure tap non-primary; some browsers send no native click.
      if(event==='pointerdown'&&e.pointerType==='touch'&&!e.isPrimary&&e.button===0){
        const button=headerExit(e)
        secondExit=button&&!button.disabled&&inExit(button,e.clientX,e.clientY)
          ?{button,id:e.pointerId,x:e.clientX,y:e.clientY,up:false}:null
      }
      if(secondExit&&e.pointerId===secondExit.id){
        const {button,x,y}=secondExit
        if(event==='pointercancel'||event==='pointermove'&&Math.hypot(e.clientX-x,e.clientY-y)>12)secondExit=null
        else if(event==='pointerup'){
          if(headerExit(e)===button&&inExit(button,e.clientX,e.clientY)&&Math.hypot(e.clientX-x,e.clientY-y)<=12)secondExit.up=true
          else secondExit=null
        }
      }
      if(event==='touchend'&&secondExit?.up){
        const {button}=secondExit,point=e.changedTouches[0]
        secondExit=null
        if(e.cancelable&&e.touches.length>0&&e.changedTouches.length===1&&headerExit(e)===button
          &&!button.disabled&&inExit(button,point.clientX,point.clientY)){
          // Consume the touch before closing; don't click the map underneath.
          e.preventDefault()
          button.click()
        }
      }
      if(event==='pointerdown' && e.isPrimary && e.button===0) {
        redirectedTap=null
        // An adjusted touch must not discard an in-progress attempt by
        // snapping from blank space onto the header's departure button.
        const attempt=phase==='heat'||phase==='review'
        const groups='.actions button,.recipes button[data-action="recipe"]'
        const button=e.pointerType==='touch'&&e.target.closest(attempt?groups+',header button.exit':groups)
        if(button){
          const inside=el=>{const r=el.getBoundingClientRect()
            return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom}
          if(!inside(button)&&(button.classList.contains('exit')||inside(button.closest('.actions,.recipes')))) redirectedTap={button,id:e.pointerId}
        }
        const el=e.target.closest('[data-action="hit"]')
        held=el&&phase==='heat'&&!paused?{el,id:e.pointerId,position:drawn,direction}:null
        if(held) el.setPointerCapture?.(e.pointerId)
      }
      if(held && held.id===e.pointerId && event==='pointerup') {
        const r=held.el.getBoundingClientRect()
        if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) held=null
        else {
          // Some browsers suppress click after an interrupted touch.
          const released=held
          win.setTimeout(()=>{ if(held===released) held=null },500)
        }
      }
      if(event==='pointercancel' && held?.id===e.pointerId) held=null
      if(event==='pointercancel' && redirectedTap?.id===e.pointerId) redirectedTap=null
    })
  }
  listen('click',e=>{
    e.stopPropagation()
    const target=e.target.closest('button')
    if(e.detail!==0&&target&&redirectedTap?.button===target){redirectedTap=null;return}
    if(target?.dataset.action==='hit'){
      // A native pointer click requires an uninterrupted matching down.
      // Zero-detail keyboard and assistive activations need no pointer.
      if(e.detail!==0 && (!held||held.el!==target||(e.pointerType&&e.pointerId>0&&e.pointerId!==held.id))) return
      if(e.detail===0 && held) return
    }
    if(target && !target.disabled) act(target.dataset.action,target.dataset.id,target)
  })
  listen('change',e=>{
    if(e.target.matches('select')){
      chosen=e.target.value;notice='';render('select')
    }
  })
  listen('keydown',e=>{
    e.stopPropagation()
    const hit=e.target.closest('[data-action="hit"]')
    if(hit && (e.code==='Space'||e.key===' '||e.key==='Enter')){
      e.preventDefault()
      if(!e.repeat && !held) act('hit',null,hit)
      return
    }
    if(e.key==='Escape'){
      e.preventDefault()
      if(!e.repeat)act((phase==='review'||phase==='heat')?'back':phase==='result'?'store':'leave')
    }
    if(e.key==='Tab'){
      const controls=Array.from(panel.querySelectorAll('button:not(:disabled),select,summary'))
      const i=controls.indexOf(shadow.activeElement)
      if(i===-1 || (e.shiftKey?i===0:i===controls.length-1)){
        e.preventDefault();controls[e.shiftKey?controls.length-1:0].focus()
      }
    }
    if(e.repeat && (e.code==='Space'||e.key==='Enter')) e.preventDefault()
  })
  function setStorageConflict(message){
    if(dead||!message||conflict===message)return
    conflict=message
    const note=panel.querySelector('.notice')
    if(note){
      note.textContent=message
      note.classList.add('warning')
      note.setAttribute('role','alert')
    }
  }
  function closeResult(){
    if(!resultScreen)return
    resultScreen.remove();resultScreen=null
    panel.inert=false
    panel.focus({preventScroll:true})
  }
  render()
  if(returnSummary){
    resultScreen=renderReturnSummary(doc,returnSummary,closeResult)
    panel.inert=true
    shadow.append(resultScreen)
    resultScreen.querySelector('.return-ledger-continue').focus({preventScroll:true})
  }else panel.focus({preventScroll:true})
  return {
    getState:()=>state,
    setStorageConflict,
    replaceState(next){
      if(dead) return
      if(!validWorkshop(next)) throw TypeError('Invalid replacement workshop state')
      state=next;reset();tab=shelf(state);recipe=defaultRecipe(state);coil=false
      chosen=state.equipped.armor;chassis=state.equipped.chassis;notice='';render()
    },
    destroy(){
      if(dead) return
      dead=true;resultScreen?.remove();reset();events.abort();link.remove();panel.remove();live.remove()
      if(oldFocus?.isConnected) oldFocus.focus?.({preventScroll:true})
    }
  }
}
