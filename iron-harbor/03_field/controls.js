import {markers,byId,angle,distance,roads,clamp} from './world.js';
import {SEA_ROUTE_MARKERS} from './sea-routes.js';
import {surfaces,objective,pathTo,actionFor,navigate} from './travel.js';
import {ROUTES,surveyMarkerInfo,SURVEY_STATUS as surveyStatus} from './survey.js';
import {MATERIALS} from '../02_workshop/workshop.js';
import {fastTravelNote,displayedSpeedKmh} from './fast-travel-note.js';
import {excavationNote} from './excavation-note.js';
const q=s=>document.querySelector(s);
const headingError=(state,waypoint)=>angle(Math.atan2(waypoint.x-state.x,state.z-waypoint.z)-state.heading);
const facingRoute=error=>Math.abs(error)<.33;
export function fieldControls(host,callbacks){
  const s=host.state;
  const keys=new Set(),pedals=new Map(),stick={id:null,x:0,y:0};
  const menu=q('#field-menu'),action=q('#field-action'),turn=q('#field-turn'),hint=q('#field-hint');
  const pad=q('#drive-pad'),thumb=q('#drive-stick'),msg=q('#field-message');
  let timeout=null,dismissOnTurn=false,open=false,selected='home';
  // Presentation only: don't show the automatic stockyard guide as an active
  // route just after an empty fast trip to a named town.
  let transferArrival=null;
  function arrivalHere(){
    if(transferArrival&&(s.destination||s.stage!=='salvage'||distance(transferArrival,s)>transferArrival.r))
      transferArrival=null;
    return transferArrival;
  }
  const touched=matchMedia('(pointer: coarse)').matches||navigator.maxTouchPoints>0;
  
  function toast(text,ms=2600,{untilTurn=false}={}){
    clearTimeout(timeout);dismissOnTurn=untilTurn;
    if(text instanceof Element){
      // Refreshing the same live receipt must not detach/reinsert it and restart its CSS.
      if(msg.firstChild!==text||msg.childNodes.length!==1)msg.replaceChildren(text);
    }else msg.textContent=text;
    msg.hidden=!text;
    if(text)timeout=setTimeout(()=>msg.hidden=true,ms);
  }
  const pressForwardAgain=touched?'前進を押し直して工房へ':'W を押し直して工房へ';
  function salvageReceipt(){
    // interact() has already switched to return and cleared the old destination.
    const goal=objective(s),waypoint=pathTo(s,goal)[0]||goal;
    const next=facingRoute(headingError(s,waypoint))?pressForwardAgain:'切り返して工房へ';
    toast('鉄片 ×2 回収　'+next,1800,{untilTurn:true});
  }
  function resetStick(){
    stick.id=null;stick.x=stick.y=0;thumb.style.transform='none';
  }
  function releasePointers(){
    resetStick();pedals.clear();
    document.querySelectorAll('#drive-pedals .held').forEach(el=>el.classList.remove('held'));
  }
  function release(){releasePointers();keys.clear();}
  // Split view and embedded browsers can reflow without a screen rotation.
  // Cancel the old touch targets only on an axis flip, not a URL-bar resize.
  let portrait=innerWidth<innerHeight;
  window.addEventListener('resize',()=>{
    const next=innerWidth<innerHeight;
    if(next!==portrait&&(stick.id!==null||pedals.size))releasePointers();
    portrait=next;
  });
  function input(){
    const values=Array.from(pedals.values());
    const drive=Number(keys.has('KeyW')||keys.has('ArrowUp')||values.includes(1))-Number(keys.has('KeyS')||keys.has('ArrowDown')||values.includes(-1));
    const steer=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));
    return {drive:drive||stick.y,steer:steer||stick.x,brake:keys.has('ShiftLeft')||keys.has('ShiftRight')};
  }
  function drag(e){
    if(e.pointerId!==stick.id)return;
    const b=pad.getBoundingClientRect(),r=b.width*.34;
    let x=(e.clientX-b.left-b.width*.5)/r,y=(b.top+b.height*.5-e.clientY)/r;
    const scale=Math.max(1,Math.hypot(x,y));x/=scale;y/=scale;
    stick.x=Math.abs(x)<.15?0:Math.sign(x)*(Math.abs(x)-.15)/.85;
    stick.y=Math.abs(y)<.13?0:Math.sign(y)*(Math.abs(y)-.13)/.87;
    thumb.style.transform='translate('+x*r+'px,'+-y*r+'px)';
  }
  pad.addEventListener('pointerdown',e=>{
    if(stick.id!==null||host.paused)return;e.preventDefault();
    stick.id=e.pointerId;pad.setPointerCapture(e.pointerId);drag(e);
  });
  pad.addEventListener('pointermove',drag);
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])pad.addEventListener(ev,e=>{if(e.pointerId===stick.id)resetStick()});
  for(const [id,dir] of [['#drive-forward',1],['#drive-back',-1]]){
    const el=q(id);el.addEventListener('pointerdown',e=>{
      if(host.paused)return;e.preventDefault();pedals.set(e.pointerId,dir);el.classList.add('held');el.setPointerCapture(e.pointerId);
    });
    for(const ev of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(ev,e=>{
      pedals.delete(e.pointerId);if(!Array.from(pedals.values()).includes(dir))el.classList.remove('held');
    });
  }
  // A second finger on a held pedal does not generate a click. Keep normal
  // click/keyboard behavior everywhere else, including workshop and town actions.
  action.addEventListener('pointerdown',e=>{
    if(host.paused||e.isPrimary||e.pointerType!=='touch'||actionFor(s)?.type!=='cache')return;
    e.preventDefault();host.interact();
  });
  action.onclick=()=>{if(!host.paused)host.interact()};
  function turnFromInput(){
    const wasIdle=s.turnTarget===null;
    host.turnAround();
    // Once the driver acts on the pickup prompt, let the existing return hint take over.
    if(wasIdle&&s.turnTarget!==null&&dismissOnTurn&&!msg.hidden)toast('');
  }
  turn.onclick=()=>{if(!host.paused)turnFromInput()};
  const fastButton=q('#field-fast-travel'),fastNotes=q('#map-fast-status');
  function updateFastTravel(id,reason=host.fastTravelStatus(id)){
    fastButton.disabled=!!reason;
    // Explain an overloaded visit before the route details: on short portrait
    // layouts the original status position sits below the first screen.
    const anchor=q(reason==='overload'?'#map-title':'.map-route-actions');
    if(fastNotes.previousElementSibling!==anchor)anchor.after(fastNotes);
    fastNotes.textContent=fastTravelNote(reason,s.driveProfile,s);
  }
  function choose(id){
    selected=id;const m=byId[id];
    const row=ROUTES[id],stamp=s.survey?.[id]??0;
    const timberClue=id==='timber'&&(stamp===1||stamp===2)
      &&new URLSearchParams(location.search).get('basin-link')==='1';
    q('#map-title').textContent=m.name+'　'+Math.round(distance(m,s))+' m';
    q('#map-text').textContent=m.trade+(timberClue?' 古い帳面に「北の林道の先に旧水路」とある。今も通れるかは不明。':'');
    const detail=q('#map-supply');
    const digNote=excavationNote(id,s);
    detail.hidden=!digNote&&(!row||!s.survey);
    detail.textContent=digNote||(!detail.hidden?row.terrain+' ｜ '+surveyStatus[stamp]
      +'。'+row.note+' 工房で '+MATERIALS[row.material]+' ×'+row.amount+'。':'');
    updateFastTravel(id);
    for(const b of document.querySelectorAll('#chart button')){
      b.classList.toggle('selected',b.dataset.id===id);b.setAttribute('aria-pressed',String(b.dataset.id===id));
    }
  }
  function settings(){
    for(const b of document.querySelectorAll('[data-hour]'))b.setAttribute('aria-pressed',String((s.fixedHour===null&&b.dataset.hour==='auto')||s.fixedHour!==null&&Math.abs(s.fixedHour-Number(b.dataset.hour))<.01));
    for(const b of document.querySelectorAll('[data-tier]'))b.setAttribute('aria-pressed',String(Number(b.dataset.tier)===s.tier));
    q('#field-thermal').setAttribute('aria-pressed',String(s.thermal));
  }
  const mapBearings=['北','北東','東','南東','南','南西','西','北西'];
  function drawMap(){
    // Map uses north-up. Keep the live route distinct from the pin being browsed.
    const sector=Math.floor(s.heading/(Math.PI/4)+.5);
    const here=arrivalHere();
    q('#map-active-route').textContent=here?'到着：'+here.name:'案内中：'+objective(s).name;
    q('#map-vehicle-bearing').textContent='車の向き：'+mapBearings[(sector%8+8)%8];
    const el=q('#chart'),px=x=>50+x*.103,pz=z=>87+z*.119;
    const point=([x,z])=>px(x)+','+pz(z);
    const lines=roads.map(r=>'<polyline points="'+r.map(point).join(' ')+'" fill="none" stroke="#80562f" stroke-width=".56" stroke-dasharray="1.38 .5"/>').join('');
    el.innerHTML='<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0H54L50 17L24 31L0 27Z" fill="#eeeeda" opacity=".65"/><path d="M0 32Q38 22 36 46Q36 70 0 63Z" fill="#718357" opacity=".56"/><path d="M54 57Q67 48 79 56L100 44V78Q78 70 54 62Z" fill="#739599" opacity=".58"/>'+lines+'<path d="M0 -3L2.5 3L0 1.6L-2.5 3Z" fill="#b82a17" stroke="#fff1cc" stroke-width=".45" transform="translate('+px(s.x)+' '+pz(s.z)+') rotate('+s.heading*180/Math.PI+')"/></svg>';
    for(const m of [...markers,...SEA_ROUTE_MARKERS]){
      if(!['town','ruin','salvage','sea-route'].includes(m.type))continue;
      const button=document.createElement('button');button.dataset.id=m.id;
      const stamp=s.survey?.[m.id]??0;
      const info=surveyMarkerInfo(m,stamp);
      button.textContent=info.label;
      button.dataset.stamp=String(stamp);
      const knownRoute=s.survey&&ROUTES[m.id];
      if(knownRoute){
        const subtitle=document.createElement('small');
        subtitle.className='route-marker-info';
        subtitle.textContent=info.subtitle;
        button.append(subtitle);
        button.setAttribute('aria-label',info.ariaLabel);
      }
      button.style.left=px(m.x)+(m.type==='sea-route'?-6:m.id==='relay'?-3:m.id==='salvage'?10:0)+'%';
      button.style.top=pz(m.z)+(m.type==='sea-route'?19:m.id==='relay'?-15:m.id==='salvage'?3:0)+'%';
      button.onclick=()=>choose(m.id);el.append(button);
    }
    choose(s.destination==='workshop'?'home':s.destination||selected);
    const count=Object.values(s.survey??{}).filter(stamp=>stamp===2).length;
    q('#field-route-stamps').textContent=s.survey?count+'/'+Object.keys(ROUTES).length:'';
    q('#field-delivered').textContent=Object.keys(s.delivered).length?'工房の受取：'+Object.entries(s.delivered).map(([k,n])=>k+' ×'+n).join('　'):'';
  }
  let mapOpener=null,mapKeyboard=false;
  function showMenu(want,keyboard=false){
    if(want&&host.paused&&!open)return;
    if(want){
      const focus=document.activeElement;
      mapOpener=keyboard&&focus?.matches('button:not(:disabled)')?focus:mapToggle;
      mapKeyboard=keyboard;
    }
    open=want;menu.hidden=!want;release();callbacks.menu(want);
    q('#field-hud').inert=want;
    const aux=q('.adventure-tools');if(aux)aux.inert=want;
    if(want){menu.scrollTop=0;toast('');}
    if(want){drawMap();settings();q('#field-close').focus({preventScroll:true})}
    else{
      const opener=mapOpener?.isConnected&&mapOpener.getClientRects().length&&!mapOpener.disabled?mapOpener:mapToggle;
      opener.focus({preventScroll:true});
      if(touched&&!mapKeyboard&&!keyboard)opener.blur();
      mapOpener=null;mapKeyboard=false;
    }
  }
  const mapToggle=q('#field-map-toggle'),mapClose=q('#field-close');
  mapToggle.onclick=e=>{if(!open)showMenu(true,e.detail===0&&e.isTrusted)};
  mapClose.onclick=e=>{if(open)showMenu(false,e.detail===0&&e.isTrusted)};
  // A second touch can emit pointerup without a synthesized click. Keep the
  // fallback limited to explicit prompts; never bypass other field actions.
  const addSecondTouch=(button,allowed)=>{
    const starts=new Map();
    button.addEventListener('pointerdown',e=>{
      if(e.pointerType==='touch'&&!e.isPrimary&&allowed())starts.set(e.pointerId,[e.clientX,e.clientY]);
    });
    for(const type of ['pointercancel','lostpointercapture'])
      button.addEventListener(type,e=>starts.delete(e.pointerId));
    button.addEventListener('pointerup',e=>{
      const from=starts.get(e.pointerId);
      starts.delete(e.pointerId);
      if(!from||!allowed()||button.hidden||button.disabled)return;
      const r=button.getBoundingClientRect(),x=e.clientX,y=e.clientY;
      if(x<r.left||x>r.right||y<r.top||y>r.bottom||Math.hypot(x-from[0],y-from[1])>12)return;
      // Go through the same click path: existing pause and accessory reset both run.
      button.click();
    });
  };
  addSecondTouch(mapToggle,()=>!host.paused&&!open);
  addSecondTouch(mapClose,()=>open);
  addSecondTouch(fastButton,()=>open);
  addSecondTouch(action,()=>!host.paused&&actionFor(s)?.type==='workshop');
  // At the first pickup the player still holds the forward pedal as instructed.
  // The highlighted turn must accept the other thumb without releasing it.
  addSecondTouch(turn,()=>!host.paused&&s.hold==='salvage'&&s.turnTarget===null&&turn.classList.contains('ready'));
  q('#field-pin').onclick=()=>{navigate(s,selected);showMenu(false);toast(byId[selected].name+'に向かう')};
  fastButton.onclick=()=>{
    if(!open)return;
    const r=host.fastTravel(selected);
    if(!r.marker){updateFastTravel(selected,r.reason);return}
    transferArrival=!s.atHome&&s.stage==='salvage'?r.marker:null;
    showMenu(false);
    toast(r.marker.name+'に到着'+(s.fastTravelDockPending?'。積荷は未納品':''));
  };
  q('#field-follow').onclick=()=>{
    transferArrival=null;
    // A detour's parked turn no longer applies when restoring home guidance.
    // Keep an existing home turn (the explicit town and workshop share a dock).
    const previous=s.stage==='return'&&s.destination?objective(s):null;
    s.destination=null;
    if(previous&&(previous.x!==byId.workshop.x||previous.z!==byId.workshop.z))s.turnTarget=null;
    showMenu(false);
  };
  for(const b of document.querySelectorAll('[data-hour]'))b.onclick=()=>{
    host.setHour(b.dataset.hour==='auto'?null:Number(b.dataset.hour));settings();
  };
  for(const b of document.querySelectorAll('[data-tier]'))b.onclick=()=>{host.setLens(Number(b.dataset.tier));settings()};
  q('#field-thermal').onclick=()=>{s.thermal=!s.thermal;settings()};
  const handled=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowRight','ArrowLeft','ArrowDown','KeyQ','KeyE','Enter','KeyV','KeyI','ShiftLeft','ShiftRight'];
  window.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey||e.target?.matches('input,textarea,select,[contenteditable=true]'))return;
    const k=e.code;
    if(s.inUnderhall)return;
    if(k==='KeyM'||k==='Escape'&&open){
      e.preventDefault();if(!e.repeat)showMenu(!open,true);return;
    }
    if(open&&k==='Tab'){
      mapKeyboard=true;
      const tabbable=[...menu.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),[tabindex]')]
        .filter(el=>el.tabIndex>=0&&el.getClientRects().length);
      const i=tabbable.indexOf(document.activeElement);
      if(tabbable.length&&(i<0||(e.shiftKey?i===0:i===tabbable.length-1))){
        e.preventDefault();tabbable[e.shiftKey?tabbable.length-1:0].focus();
      }
      return;
    }
    if(host.paused||!handled.includes(k)||k==='Enter'&&e.target?.matches('button:focus-visible'))return;
    e.preventDefault();
    // A menu may clear held keys; OS repeats must not restart driving until a new press.
    if(e.repeat)return;
    keys.add(k);
    if(k==='KeyQ')turnFromInput();
    if(k==='KeyE'||k==='Enter')host.interact();
    if(k==='KeyV')host.setLens((s.tier+1)%3);
    if(k==='KeyI')s.thermal=!s.thermal;
  });
  window.addEventListener('keyup',e=>keys.delete(e.code));
  window.addEventListener('blur',release);
  // Some mobile browsers preserve pointer capture across a rotation or page cache.
  window.addEventListener('orientationchange',release);
  globalThis.screen?.orientation?.addEventListener?.('change',release);
  window.addEventListener('pagehide',release);
  window.addEventListener('contextmenu',e=>{if(e.target.closest('#field-hud'))e.preventDefault()});
  document.addEventListener('visibilitychange',release);
  const setText=(el,v)=>{if(el.textContent!==v)el.textContent=v};
  let prev=-1,waypoint=null,lastKey='';
  function update(){
    const here=arrivalHere(),m=here||objective(s),d=distance(m,s),near=d<=m.r;
    const actionNow=actionFor(s);
    const newKey=m.id+':'+s.stage+':'+s.destination;
    if(newKey!==lastKey||prev+1/9<s.time||prev>s.time){
      prev=s.time;lastKey=newKey;
      waypoint=pathTo(s,m)[0]||m;
    }
    const arrow=headingError(s,waypoint);
    q('#field-arrow').style.transform='rotate('+arrow+'rad)';
    q('#field-route').classList.toggle('arrived',near);
    const ctx=markers.find(a=>a.type!=='giant'&&a.type!=='workshop'&&distance(a,s)<(a.type==='town'?31:21));
    const loc=ctx?.name||(s.z>-92?'炉ノ窪街道':s.z>-215?'干海盆・南縁':'干海盆');
    const time=Math.floor(s.hour*60);
    const txt=String(Math.floor(time/60)).padStart(2,'0')+':'+String(time%60).padStart(2,'0');
    setText(q('#field-location'),loc+'　'+txt);
    setText(q('#field-goal'),here?here.name+'に到着':near?(m.id==='workshop'?'工房に帰着':'目的地に到着'):(m.id==='workshop'?'工房に戻る':m.id==='salvage'?'積み場へ':m.name+'へ'));
    setText(q('#field-meters'),String(Math.round(d)));
    setText(q('#speed-number'),String(displayedSpeedKmh(s.speed)));
    setText(q('#field-ground'),surfaces[s.surface]?.name+(s.thermal?'　赤外線':''));
    action.hidden=!actionNow;if(actionNow)setText(action,touched?actionNow.label:actionNow.label+'　E');
    let next='';
    const turnKey=touched?'切り返し':'切り返し（Q）';
    const forward=touched?'前進を長押し':'W を長押し';
    const straight=facingRoute(arrow),stoppedByObstacle=s.blockageTime>.36;
    const atBase=s.atHome&&actionNow?.type==='workshop';
    const waiting=s.stage==='return'&&!s.destination&&!straight&&s.turnTarget===null&&!s.disabled;
    hint.classList.toggle('yard-guide',atBase&&!s.destination&&!s.tier&&!s.disabled);
    // After a fitting or reload, the same map button names the next action.
    // Restore the ordinary map as soon as a destination is set or you leave.
    const chooseTrip=!!(atBase&&s.hasGear&&!s.destination&&!s.tier&&!s.disabled);
    if(mapToggle.classList.contains('trip-pick')!==chooseTrip){
      mapToggle.classList.toggle('trip-pick',chooseTrip);
      setText(mapToggle.querySelector('span'),chooseTrip?'行き先':'地図');
      mapToggle.setAttribute('aria-label',chooseTrip?'地図を開いて行き先を選ぶ':'地図・時刻・音の設定を開く');
    }
    if(s.evacuationMode==='down')next='動けない。「工房へ救援」で撤退';
    else if(s.evacuationMode==='foot')next=s.partnerRecoverable?'ポンコのそばで「回収」':'車体大破。徒歩で工房へ戻ろう';
    else if(s.disabled)next='「工房へ救援」で素材を持ち帰れます';
    else if(stoppedByObstacle)next='障害物で停止。後退して向きを変えよう';
    else if(atBase&&s.fastTravelDockPending)next='積荷はそのまま。工房に入ると納品できます';
    else if(!s.destination&&!s.tier){
      if(actionNow?.type==='cache')next='黄旗の詰所｜拾うか、通り過ぎるか';
      else if(s.stage==='home'&&atBase&&!s.delivered['鉄片']&&!s.hasGear)next=actionNow.label+'か、出発して鉄片を集めよう';
      else if(s.stage==='home'&&atBase)next=s.hasGear?actionNow.label+'か、地図から次の町を選ぼう':actionNow.label+' → 製作 → 装備する';
      else if(waiting)next=turnKey+'で工房の方へ';
      else if(s.stage==='return'&&s.turnTarget!==null)next='方向転換中。そのまま '+forward;
      else if(s.stage==='return'&&Math.abs(s.speed)<1)next=s.hold==='salvage'?pressForwardAgain:forward+'で工房へ戻ろう';
      else if(s.stage==='outbound'&&atBase&&Math.cos(s.heading)<0&&s.turnTarget===null)next=turnKey+'で峠の方へ';
      else if(s.stage==='outbound'&&atBase)next=s.hasGear?'装甲を装備中。地図で次の町を選ぼう':forward+'で出発。鉄片を2枚拾おう';
      else if(s.stage==='salvage'&&Math.abs(s.speed)<1&&actionNow?.type==='salvage')next='鉄片を回収して工房へ戻ろう';
      else if(Math.abs(s.speed)<1&&Math.abs(s.x)<18&&s.z<0&&s.z>=-230)next=straight?forward+'で先へ':'左の矢印に合わせて進もう';
    }
    turn.classList.toggle('ready',waiting&&!stoppedByObstacle);
    hint.hidden=!next;if(next)setText(hint,next);
    q('#field-scope').hidden=!s.tier;
    if(s.tier)setText(q('#field-optic'),(s.scenic?'峠の巨影　':'')+(s.tier===1?'望遠':'精密')+(s.thermal?' / IR':''));
    turn.style.opacity=s.turnTarget===null?'1':'.59';
  }
  return {toast,salvageReceipt,release,input,update,showMenu};
}

