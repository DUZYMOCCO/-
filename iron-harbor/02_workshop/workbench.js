import {createWorkshop, validWorkshop, rideProfile, planCraft, heatPosition, hitPoints, heatingScore,
  forge, equip, switchChassis, switchEngine, loadoutStatus, ENGINE_TYPES, tieRibbon, CHASSIS, RECIPES, MATERIALS, TRAITS} from './workshop.js'
import {garageArt} from './garage-art.js'

const styleURL=new URL('./workbench.css',import.meta.url).href
const pad=n=>String(n).padStart(2,'0')
const pct=n=>Math.round(n*100)
const gradeName=['','並','良','上']
const ids=Object.keys(MATERIALS)
const tabs={forge:'製作',gear:'装備',chassis:'車台',home:'みんな'}
const people={boy:'ぼく',grandpa:'じいちゃん',sister:'妹',friend:'幼なじみ',bot:'相棒'}
const nameOf=p=>p?RECIPES[p.recipe].label+' #'+pad(p.serial):'装甲なし'
const button=(action,label,{id='',cls='',selected,disabled=false,extra=''}={})=>
  `<button type="button" data-action="${action}" ${id?'data-id="'+id+'"':''} class="${cls}"
    ${disabled?'disabled':''} ${selected===undefined?'':'aria-pressed="'+selected+'"'} ${extra}>${label}</button>`
const note=(label,text)=>`<div class="note"><b>${label}</b><span>${text}</span></div>`
const title=(s,n='')=>`<div class="subhead"><h2>${s}</h2>${n?'<small>'+n+'</small>':''}</div>`
const costLabel=cost=>ids.filter(k=>cost[k]).map(k=>MATERIALS[k]+' ×'+cost[k]).join(' · ')
const usedGrades=source=>ids.filter(k=>source[k].length).map(k=>MATERIALS[k]+' '+source[k].map(g=>gradeName[g]).join('・')).join('　')
const defaultRecipe=s=>planCraft(s,{recipe:'patch'}).ok?'patch':planCraft(s,{recipe:'shell'}).ok?'shell':'patch'
const canBuild=s=>['patch','shell'].some(recipe=>planCraft(s,{recipe}).ok)
const shelf=s=>s.parts.length&&!canBuild(s)?'gear':'forge'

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
export function mountWorkshop(container,{state=createWorkshop(),onChange=()=>{},onLeave=()=>{},storageWarning=false}={}) {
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
  let chosen=state.equipped.armor, chassis=state.equipped.chassis
  let preview=null,mode='manual',hits=[],started=0,held=null,notice='',problem=storageWarning
  const events=new win.AbortController()
  const options=()=>({recipe,quality:level,coil})
  const selectedPart=()=>state.parts.find(p=>p.id===chosen)
  const now=()=>win.performance.now()
  const pointerAt=t=>hits.length%2?1-heatPosition(t-started):heatPosition(t-started)
  const reset=()=>{
    if (frame) win.cancelAnimationFrame(frame)
    if (armTimer) win.clearTimeout(armTimer)
    armTimer=0
    frame=0; held=null; phase='menu'; hits=[]; preview=null
  }
  function commit(next,msg) {
    if (next!==state) {
      state=next
      try { problem=onChange(state,rideProfile(state))===false } catch { problem=true }
    }
    notice=msg||''
    live.textContent=notice
  }
  function profileForPreview(){
    if(tab==='gear'||phase==='result') return rideProfile(equip(state,chosen))
    if(tab==='chassis') return rideProfile(switchChassis(state,chassis))
    return rideProfile(state)
  }
  function inventory() {
    return `<div class="stores">${ids.map(k=>`<div data-stock="${k}"><span>${MATERIALS[k]}</span><b>${state.inventory[k]}</b></div>`).join('')}</div>`
  }
  function stats(base,p) {
    const pairs=[['出力',base.enginePower,p.enginePower],['耐久',base.maxHp,p.maxHp],['加速',pct(base.accel),pct(p.accel)],['旋回',pct(base.turn),pct(p.turn)],['浅瀬',pct(base.terrain.shallow*base.speed),pct(p.terrain.shallow*p.speed)]]
    return `<div class="stats">${pairs.map(([k,a,b])=>`<div><span>${k}</span><b class="${a===b?'':b>a?'up':'down'}">${b}<small>${a===b?'':(b>a?'+':'−')+Math.abs(b-a)}</small></b></div>`).join('')}</div>`
  }
  function forgeMenu() {
    const plan=planCraft(state,options())
    const mixed=ids.some(k=>plan.cost?.[k] && state.grades[k].filter(Boolean).length>1)
    return `${inventory()}
      <div class="recipes">${Object.entries(RECIPES).map(([id,r])=>button('recipe',
        `<b>${r.label}</b><span>${costLabel(r.cost)}</span>`,{id,selected:recipe===id})).join('')}</div>
      <div class="explain"><strong>${RECIPES[recipe].blurb}</strong><span>重さ ${RECIPES[recipe].mass}　／　車台の目安 ${CHASSIS[state.equipped.chassis].capacity}</span></div>
      ${mixed||state.inventory.coil?`<div class="inline">
       ${mixed?button('quality',level==='high'?'上物から使う ⇄':'並から使う ⇄',{cls:'soft'}):''}
       ${state.inventory.coil?button('coil',coil?'✓ 導線束で旋回補助':'＋ 導線束で旋回補助',{selected:coil,cls:'soft'}):''}
      </div>`:''}
      ${plan.ok ? `<div class="source"><b>使用</b> ${usedGrades(plan.source)}${coil?'　旋回 +8%':''}</div>
        <div class="actions">${button('start','熱合わせを始める',{cls:'primary'})}${button('auto','おまかせ 70点')}</div>`:
        `${note('不足',plan.reason)}<p class="hint">${recipe==='patch'?'塩溜の積み場で鉄片を拾おう。戦わずに戻ってもいい。':'小型から鉄片と鉄殻を回収しよう。'}</p>
        ${!canBuild(state)?button('leave','拾いに出る　→',{cls:'primary full'}):button('available','手持ちで作れる装甲へ',{cls:'full'})}`}
    `
  }
  function heatGame() {
    const points=hits.map(hitPoints)
    const grade=mode==='auto'?70:heatingScore(hits)
    return `${title(RECIPES[recipe].label,phase==='heat'?'熱合わせ　'+hits.length+' / 3':'最終確認')}
    ${phase==='heat'?`<p>金色の帯で叩こう。左右から交互に3回。<br>何周待っても大丈夫。</p>
      <div class="meter" aria-hidden="true"><i class="sweep"></i></div>
      <div class="beats">${[0,1,2].map(i=>`<span class="${i===hits.length?'waiting':''}">${['一','二','三'][i]}打　${points[i]?('+'+points[i]):'…'}</span>`).join('')}</div>
      ${button('hit','叩く　'+(hits.length+1)+' / 3',{cls:'primary full hit'})}
      <div class="actions quiet">${button('back','戻る')+button('auto','おまかせ 70点')}</div>`:
      `<div class="score"><strong>${grade}</strong><span>／ 100<br>${mode==='auto'?'じいちゃん仕上げ':grade>=95?'会心の三打':grade>=75?'いい仕上がり':'素朴な仕上がり'}</span></div>
      <p>使う素材：${usedGrades(preview.source)}<br>仕上げると素材を消費。今の装甲は残るよ。</p>
      ${button('finish','この出来で仕上げる',{cls:'primary full'})}
      <div class="actions quiet">${button('back','戻る')+button('start','無料でやり直す')}</div>`}`
  }
  function gearMenu() {
    const part=selectedPart(),done=phase==='result',current=state.equipped.armor===chosen,fit=loadoutStatus(state,{armor:chosen})
    if (!state.parts.length) return `${title('装甲の棚')+note('空き','まだ装甲がない。新しく作ったものは、ここに残る。')}${button('tab','製作へ',{id:'forge',cls:'full'})}`
    return `${done?title('装甲ができた！','棚に保管済み'):`<label class="picker">装甲の棚<select aria-label="試着する装甲">${[...state.parts].reverse().concat(null).map(p=>`<option value="${p?.id||'bare'}" ${(p?.id||'bare')===chosen?'selected':''}>${nameOf(p)}${state.equipped.armor===(p?.id||'bare')?'　装備中':''}</option>`).join('')}</select></label>`}
      ${part?`<div class="part">${done?'<h3>'+nameOf(part)+'</h3>':''}
        <div class="spec"><b>耐久 +${part.hp}</b><span>重さ ${part.mass}</span><span>出来 ${part.score}点</span></div>
        ${note(TRAITS[part.trait].label,TRAITS[part.trait].bonus+(part.coil?'・導線束で旋回 +8%':''))}
        <p class="source">${usedGrades(part.source)}<br>素材 ×${part.factors.material}　出来 ×${part.factors.workmanship}　特性 ×${part.factors.luck}</p></div>`:
        note('身軽','装甲を外すと、初めの軽さに戻る。外した装甲は棚に残る。')}
      <div class="actions">
      ${button('equip',current?'装備中':part?'装備する':'装甲を外す',{cls:'primary',disabled:current||!fit.ok})}
      ${!fit.ok?'<div class="note"><b>積載上限を超える</b><span>必要 '+fit.load+' ／ 上限 '+fit.limit+'</span></div>':''}
      ${done?button('store','装備せず保管'):current?button('leave','出発する　→'):button('revert','元の装備を見る')}</div>`
  }

  const baseEngine=()=>state.equipped.engine??'stock';
  function chassisMenu() {
    const found=state.garage.includes('skiff'),current=chassis===state.equipped.chassis
    const c=CHASSIS[chassis], p=profileForPreview(),fit=loadoutStatus(state,{chassis})
    const engines=Object.entries(ENGINE_TYPES).map(([id,e])=>{
      const offer=loadoutStatus(state,{engine:id});
      return button('engine',`<b>${e.label}</b><span>出力 ${e.power} ・ ${offer.load}/${offer.limit}${offer.ok?'':' 上限超過'}</span>`,
        {id,selected:baseEngine()===id,disabled:!offer.ok});
    }).join('');
    return `<div class="recipes">${Object.entries(CHASSIS).map(([id,v])=>button('chassis',
      `<b>${v.label}</b><span>${id==='skiff'&&!found?'未発掘':v.wheels+'輪 ・ 荷重目安 '+v.capacity}</span>`,
      {id,selected:id===chassis,disabled:!state.garage.includes(id)})).join('')}</div>
      <p>${c.blurb}</p>
      ${!fit.ok?note('載せ替え不可','先に装甲またはエンジンを軽くして。 負荷 '+fit.load+'／'+fit.limit):''}
      ${title('エンジン','試作・載せ替え自由')}
      <div class="recipes">${engines}</div>
      ${note('やりくり','軽量機は荷重枠＋1。重トルク機は荷重＋2だが、浅瀬や雪で粘る。')}
      <div class="road">舗装 ${pct(p.speed)}　砂 ${pct(p.speed*p.terrain.sand)}　雪 ${pct(p.speed*p.terrain.snow)}　森 ${pct(p.speed*p.terrain.forest)}</div>
      ${found?note('保管','今の装甲を載せ替える。元の車台もここに残る。'):note('手がかり','旧荷継場で古い車台を発掘して、工房へ持ち帰ろう。')}
      ${found?button('switch',current?'使用中':'この車台に乗り換える',{disabled:current||!fit.ok,cls:'primary full'}):button('leave','探しに出る　→',{cls:'primary full'})}`
  }
  function homeMenu(){
    return `<div class="people">${Object.entries(people).map(([id,label])=>button('talk',label,{id,selected:id===who})).join('')}</div>
      <div class="story"><small>${who==='boy'?'ぼくの手帳':who==='bot'?'相棒　／　充電中':people[who]}</small><p>${speak(state,who,extra)}</p></div>
      <div class="actions">${button('next',extra?'もう一度':'つづき')}
      ${who==='sister'?button('ribbon',state.ribbon?'リボンを外す':'リボンを結ぶ',{cls:'primary'}):''}
      ${who==='grandpa'?button('tab','教わって作る',{id:'forge',cls:'primary'}):''}
      ${who==='friend'?button('tab','車台を調べる',{id:'chassis',cls:'primary'}):''}
      ${who==='bot'?button('tab','荷台を見る',{id:'forge',cls:'primary'}):''}
      ${who==='boy'?button('leave','出発する　→',{cls:'primary'}):''}</div>`
  }
  function render(focus) {
    if (dead) return
    if(frame) win.cancelAnimationFrame(frame)
    frame=0
    const base=rideProfile(state),p=profileForPreview()
    const isPreview=p.armorId!==base.armorId||p.chassis!==base.chassis
    const d=state.lastDelivery
    const hint=notice||(!state.returns?'じいちゃん「前進を押したまま、積み場の鉄片を拾いに行きな」':
      !state.parts.length&&tab==='forge'&&canBuild(state)?'3回叩くか「おまかせ」。仕上げたら装備しよう。':
      d?.chassis&&base.chassis==='cart'&&tab!=='chassis'?'旧型の渡り車を回収。「車台」で乗り換えられる。':
      tab==='home'?'みんなが帰りを待っていた。':
      isPreview?(tab==='chassis'?'乗り換え前の比較。元の車台も車庫に残る。':'試着中。装備を決めるまで元のまま。'):
      p.overload?'車台の目安を超えている。加速と旋回が鈍る。':
      '工房では、前の装甲を残したまま何度でも載せ替えられる。')
    const contents=(phase==='heat'||phase==='review')?heatGame():
      (phase==='result'||tab==='gear')?gearMenu():tab==='forge'?forgeMenu():tab==='chassis'?chassisMenu():homeMenu()
    if(phase!=='heat')panel.scrollTop=0
    const oldY=panel.querySelector('.controls')?.scrollTop||0
    panel.innerHTML=`<div class="board">
      <header><div class="sign"><i></i><div><small>鉄喰いの港　／　帰還 ${pad(state.returns)}</small><h1>隠れ町の工房</h1></div></div>
        ${button('leave','出発　↗',{cls:'exit'})}</header>
      <div class="split">
        <div class="stage">
          <div class="art">${garageArt(p,{active:tab==='home'||phase==='result'})}</div>
          <div class="label"><span>${isPreview?'試着':'使用中'}</span>
            <b>${CHASSIS[p.chassis].label}</b><em>${nameOf(state.parts.find(a=>a.id===p.armorId))}</em></div>
          ${stats(base,p)}
          <div class="road" data-payload>装備荷重 ${p.mass} / ${p.payloadLimit}　・　素材回収は別扱い</div>
          <div class="notice ${problem?'warning':''}">${problem?'端末に保存できません。再読み込みすると記録が失われます。':hint}</div>
        </div>
        <div class="desk">
          <nav aria-label="工房メニュー">${Object.entries(tabs).map(([id,label])=>button('tab',label,{id,selected:phase==='result'?id==='gear':id===tab})).join('')}</nav>
          <div class="controls" tabindex="-1">${contents}</div>
        </div>
      </div>
    </div>`
    if (phase==='heat') {
      const needle=panel.querySelector('.sweep')
      const step=()=>{
        if (dead||phase!=='heat') return
        needle.style.left=(pointerAt(now())*100)+'%'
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
    if(focus){
      const el=panel.querySelector(focus)
      el?.focus({preventScroll:true})
      if(el && ['hit','equip','finish'].some(k=>focus.includes(k))) {
        const box=panel.querySelector('.controls')
        const r=el.getBoundingClientRect(),view=box.getBoundingClientRect()
        if(r.bottom>view.bottom) box.scrollTop+=r.bottom-view.bottom+8
        if(el.getBoundingClientRect().bottom>panel.getBoundingClientRect().bottom)panel.scrollTop+=el.getBoundingClientRect().bottom-panel.getBoundingClientRect().bottom+12
      }
    }
  }
  function chooseTab(id) {
    reset()
    tab=id;notice=''
    chosen=state.equipped.armor
    chassis=state.equipped.chassis
    if(tab==='forge'&&!planCraft(state,options()).ok){recipe=defaultRecipe(state);coil=false}
  }
  function begin(auto) {
    const plan=planCraft(state,options())
    if(!plan.ok){notice=plan.reason;return}
    preview=plan;mode=auto?'auto':'manual';hits=[];held=null
    started=now();phase=auto?'review':'heat'; notice='仕上げるまでは、素材を消費しない。'
  }
  function act(action,id,el) {
    if(dead) return
    let focus
    if(action==='leave') {
      reset()
      onLeave(state,rideProfile(state))
      if(!dead)render()
      return
    }
    switch(action) {
      case 'tab': chooseTab(id); focus='[data-action="tab"][data-id="'+id+'"]'; break
      case 'recipe': recipe=id; notice=''; break
      case 'quality': level=level==='high'?'low':'high';break
      case 'available': recipe=defaultRecipe(state); coil=false; break
      case 'coil': coil=!coil; break
      case 'start': begin(false); focus='[data-action="hit"]'; break
      case 'auto': begin(true);focus='[data-action="finish"]';break
      case 'back': reset(); notice='素材は使わずに戻した。';focus='[data-action="start"]';break
      case 'hit': {
        if (phase!=='heat' || hits.length>=3) return
        const position=held?.el===el&&now()-held.at<3000?held.position:pointerAt(now())
        held=null
        hits.push(Math.round(position*10000)/10000)
        if (hits.length===3) {
          phase='review'; focus='.controls'
        } else {
          // Alternate entry sides. Three taps on the same gold crossing cannot all score.
          started=now()
          focus='[data-action="hit"]'
        }
        live.textContent=hits.length+'打、'+hitPoints(position)+'点'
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
        commit(equip(state,chosen),chosen==='bare'?'装甲を外した。いつでも棚から戻せる。':'装備した。次は地図を開いて、好きな町へ。')
        reset();tab='gear';focus='[data-action="leave"]'; break
      case 'store': reset();tab='gear';chosen=state.equipped.armor;notice='装備はそのまま。新しい装甲は棚にしまった。';break
      case 'revert': chosen=state.equipped.armor; notice='';break
      case 'chassis': chassis=id; notice='';break
      case 'engine': {
        const next=switchEngine(state,id)
        commit(next,next===state?'この組み合わせは積載上限を超える。':'エンジンを載せ替えた。')
        break
      }
      case 'switch':
        commit(switchChassis(state,chassis),'乗り換えた。前の車台も車庫に残っている。')
        focus='[data-action="leave"]'; break
      case 'talk': who=id; extra=false;notice=''; break
      case 'next': extra=!extra;break
      case 'ribbon': commit(tieRibbon(state,!state.ribbon),state.ribbon?'赤いリボンは妹に預けた。':'工房の目印。赤いリボンを結んだ。');extra=false;break
      default:return
    }
    if(!focus && el?.matches(':focus-visible')) focus='[data-action="'+action+'"]'+(id?'[data-id="'+id+'"]':'')
    render(focus)
  }
  const listen=(type,fn)=>panel.addEventListener(type,fn,{signal:events.signal})
  for(const event of ['pointerdown','pointerup','pointermove','pointercancel','mousedown','mouseup','touchstart','touchmove','touchend','wheel','keyup','keypress']){
    listen(event,e=>{
      e.stopPropagation()
      if(event==='pointerdown' && e.target.closest('[data-action="hit"]') && e.isPrimary) {
        const at=now()
        held={at,el:e.target.closest('button'),position:pointerAt(at)}
      }
      if (event==='pointercancel') held=null
    })
  }
  listen('click',e=>{
    e.stopPropagation()
    const target=e.target.closest('button')
    if(target && !target.disabled) act(target.dataset.action,target.dataset.id,target)
  })
  listen('change',e=>{
    if(e.target.matches('select')){
      chosen=e.target.value;notice='';render('select')
    }
  })
  listen('keydown',e=>{
    e.stopPropagation()
    if(e.key==='Escape'){
      e.preventDefault()
      if(!e.repeat)act((phase==='review'||phase==='heat')?'back':phase==='result'?'store':'leave')
    }
    if(e.key==='Tab'){
      const controls=Array.from(panel.querySelectorAll('button:not(:disabled),select'))
      const i=controls.indexOf(shadow.activeElement)
      if(i===-1 || (e.shiftKey?i===0:i===controls.length-1)){
        e.preventDefault();controls[e.shiftKey?controls.length-1:0].focus()
      }
    }
    if(e.repeat && (e.code==='Space'||e.key==='Enter')) e.preventDefault()
  })
  render();panel.focus({preventScroll:true})
  return {
    getState:()=>state,
    replaceState(next){
      if(dead) return
      if(!validWorkshop(next)) throw TypeError('Invalid replacement workshop state')
      state=next;reset();tab=shelf(state);recipe=defaultRecipe(state);coil=false
      chosen=state.equipped.armor;chassis=state.equipped.chassis;notice='';render()
    },
    destroy(){
      if(dead) return
      dead=true;reset();events.abort();link.remove();panel.remove();live.remove()
      if(oldFocus?.isConnected) oldFocus.focus?.({preventScroll:true})
    }
  }
}
