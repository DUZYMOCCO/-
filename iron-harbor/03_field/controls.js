import {installFieldView} from '../integration/field-view.js';
import {markers,byId,angle,distance,roads,clamp,settlementAt} from './world.js';
import {SEA_ROUTE_MARKERS} from './sea-routes.js';
import {surfaces,objective,pathTo,actionFor,navigate} from './travel.js';
import {ROUTES,surveyMarkerInfo,SURVEY_STATUS as surveyStatus} from './survey.js';
import {MATERIALS} from '../02_workshop/workshop.js';
import {fastTravelNote,displayedSpeedKmh} from './fast-travel-note.js';
import {excavationNote} from './excavation-note.js';
import {fastTravelShort,mapDestinationId,mapRouteHeading,mapSelectionState,mapFollowState,
  mapAnchorGuide,mapHereTagSide,isMapPinMarker,estimatedPinSize,mapPinArt,mapRect,mapPlaceName,
  mapPinNameSide,mapPinNameSize,mapPinPlacements} from './map-surface.js';
const q=s=>document.querySelector(s);
const routeStopped=s=>Math.abs(s.speed)<.055&&s.turnTarget===null;
// Read-only display source for the existing PONCO material round-trip leg.
// An explicit player destination always wins; this never writes state.
export function fieldAutoMarker(s,autoGoal,byId){
  if(s.destination||!autoGoal)return null;
  if(autoGoal!=='salvage'&&autoGoal!=='workshop'&&autoGoal!=='home')return null;
  return byId[autoGoal]??null;
}
// HUD only: a workshop arrival needs the real home state and a stopped vehicle.
// The travel tick keeps owning atHome/departure; while still moving, keep the
// ordinary distance and direction arrow instead of claiming an early arrival.
export function fieldRouteHud(s,marker,d,here=null,auto=false){
  // Free exploration without a map-selected destination has no route to draw.
  if(!here&&!auto&&s.stage==='outbound'&&!s.destination&&s.evacuationMode!=='foot'&&s.evacuationMode!=='down')
    return {arrived:false,goal:'目的地なし',meters:'',unit:false};
  const near=d<=marker.r;
  // byId.home is the town alias at the same point/radius as byId.workshop.
  const homeMarker=marker.id==='workshop'||marker.id==='home';
  const homeArrived=!here&&homeMarker&&s.atHome&&!s.departed&&routeStopped(s);
  const arrived=homeArrived||near&&!homeMarker;
  const goal=here?here.name+'に到着'
    :homeArrived?'工房に帰着'
    :near&&!homeMarker?'目的地に到着'
    :homeMarker?'工房に戻る'
    :mapPlaceName(marker)+'へ';
  return {arrived,goal,meters:homeArrived?'到着':String(Math.round(d)),unit:!homeArrived};
}
// HUD navigation is shown for the player's explicit map destination, arrivals,
// a running existing PONCO round-trip (read-only leg goal), or the existing
// progression legs (salvage/return/evacuation). Free outbound exploration
// stays neutral instead of promoting the story overlook as a goal.
export function fieldNavigation(s,here=null,autoGoal=null){
  if(here)return {active:true,explicit:false,marker:here};
  if(s.destination&&byId[s.destination])
    return {active:true,explicit:true,marker:byId[s.destination]};
  const auto=fieldAutoMarker(s,autoGoal,byId);
  if(auto)return {active:true,explicit:false,auto:true,marker:auto};
  if(s.evacuationMode==='foot'||s.evacuationMode==='down')
    return {active:true,explicit:false,marker:objective(s)};
  // Only a real workshop delivery (transient homeArrival set by the travel
  // state machine) that is still stopped at home keeps the one HUD slot on
  // 工房に帰着 / 到着. A fresh start, an undelivered home stage or a mid-way
  // stop never sets it, and choosing a pin, driving or turning clears it.
  const deliveredHome=s.stage==='home'&&s.homeArrival===true&&
    s.atHome&&!s.departed&&!s.destination&&routeStopped(s);
  if(s.stage==='return'||s.stage==='salvage'||deliveredHome)
    return {active:true,explicit:false,marker:objective(s)};
  return {active:false,explicit:false,marker:null};
}
export function fieldRouteDisplay(s,here=null,autoGoal=null){
  const nav=fieldNavigation(s,here,autoGoal);
  if(!nav.active)
    return {active:false,marker:null,arrived:false,goal:'目的地なし',meters:'',unit:false};
  const d=distance(nav.marker,s);
  return {active:true,marker:nav.marker,...fieldRouteHud(s,nav.marker,d,here,nav.auto===true)};
}
// The orange next-action button already names its action. If a hint repeats
// that same label, hide the redundant hint instead of competing with it.
export function fieldHintVisible(next,actionNow){
  if(!next)return false;
  return !(actionNow?.label&&next.includes(actionNow.label));
}
// One orange button, one natural action: whatever can be done right now
// (workshop stairs, pickup, loading, and so on). Choosing a map destination is
// an optional player decision, so it is never promoted as a standing next step
// and no secondary map/staff button is offered beside it. Picking a pin and
// confirming with ここへ remain the only path that starts navigation.
export function fieldPrimaryAction(s,actionNow){
  return actionNow?{...actionNow,secondary:null}:null;
}
const headingError=(state,waypoint)=>angle(Math.atan2(waypoint.x-state.x,state.z-waypoint.z)-state.heading);
const facingRoute=error=>Math.abs(error)<.33;
export function fieldHint(s,{touched=false,arrow=0,actionNow=null,autoDriving=false,
  pressForwardAgain=touched?'前進を押し直して工房へ':'W を押し直して工房へ'}={}){
  let next='';
  const turnKey=touched?'切り返し':'切り返し（Q）';
  const forward=touched?'前進を長押し':'W を長押し';
  const straight=facingRoute(arrow),stoppedByObstacle=s.blockageTime>.36;
  const atBase=s.atHome&&actionNow?.type==='workshop';
  const stairsHint=actionNow?actionNow.label+(touched?'':'（E）'):'';
  const noGearDeparture=forward+'で出発。鉄片を2枚拾おう';
  const waiting=s.stage==='return'&&!s.destination&&!straight&&s.turnTarget===null&&!s.disabled;
  const navigating=!!(s.destination&&byId[s.destination]||s.stage==='return'||s.stage==='salvage'||s.evacuationMode==='foot'||s.evacuationMode==='down');
  if(s.evacuationMode==='down')next='動けない。「工房へ救援」で撤退';
  else if(s.evacuationMode==='foot')next=s.partnerRecoverable?'ポンコのそばで「回収」':'車体大破。徒歩で工房へ戻ろう';
  else if(s.disabled)next='「工房へ救援」で素材を持ち帰れます';
  else if(stoppedByObstacle)next='障害物で停止。後退して向きを変えよう';
  else if(atBase&&s.fastTravelDockPending)next='積荷はそのまま。工房に入ると納品できます';
  else if(!s.destination&&!s.tier){
    if(actionNow?.type==='cache')next='黄旗の詰所｜拾うか、通り過ぎるか';
    else if(s.stage==='home'&&atBase&&!s.delivered['鉄片']&&!s.hasGear)
      next=actionNow.label+(autoDriving?'か、鉄片を集めよう':'か、出発して鉄片を集めよう');
    else if(s.stage==='home'&&atBase)next=autoDriving?'PONCOが道へ向きを戻しています'
      :s.hasGear?stairsHint:actionNow.label+' → 製作 → 装備する';
    else if(waiting)next=autoDriving?'PONCOが工房へ向きを戻しています':turnKey+'で工房の方へ';
    // PONCO's own return turn is not manual driving: keep the W guide for the
    // player's own turn only, and name what PONCO is doing while it turns.
    else if(s.stage==='return'&&s.turnTarget!==null)
      next=autoDriving?'PONCOが工房へ向きを戻しています':'方向転換中。そのまま '+forward;
    else if(s.stage==='return'&&Math.abs(s.speed)<1)
      next=autoDriving?'PONCOが工房へ運びます':s.hold==='salvage'?pressForwardAgain:forward+'で工房へ戻ろう';
    else if(s.stage==='outbound'&&atBase&&Math.cos(s.heading)<0&&s.turnTarget===null)next=turnKey+'で道の方へ';
    else if(s.stage==='outbound'&&atBase)
      next=autoDriving?'鉄片を2枚拾おう':s.hasGear?stairsHint:noGearDeparture;
    else if(s.stage==='salvage'&&Math.abs(s.speed)<1&&actionNow?.type==='salvage')next='鉄片を回収して工房へ戻ろう';
    else if(Math.abs(s.speed)<1&&Math.abs(s.x)<18&&s.z<0&&s.z>=-230)
      next=navigating?(straight?forward+'で先へ':'左の矢印に合わせて進もう'):'';
  }
  return {next,atBase,waiting,stoppedByObstacle};
}
// Map projection shared by roads, pins and the current-location marker.
export const mapPoint=(x,z)=>({x:50+x*.103,z:87+z*.119});
// A place-name pin that lands on the ▲ may only move its name label. The
// triangle stays at the exact projected point, so the marker never lies.
export const MAP_LABEL_CLEAR=4.5;
export function mapLabelSide(here,marker){
  if(!here||!marker)return '';
  const p=mapPoint(marker.x,marker.z);
  return Math.abs(p.x-here.x)<MAP_LABEL_CLEAR&&Math.abs(p.z-here.z)<MAP_LABEL_CLEAR
    ?(here.z>=50?'above':'below'):'';
}
// Describe the real player position (and the wreck when on foot). Points outside
// the map are omitted instead of being clamped to a false location.
export function mapHereInfo(s){
  const mode=s.evacuationMode??'vehicle',onFoot=mode==='foot'||mode==='down';
  const at=(x,z,cls,label,aria,glyph)=>{
    if(!Number.isFinite(x)||!Number.isFinite(z))return null;
    const p=mapPoint(x,z);
    return p.x>=0&&p.x<=100&&p.z>=0&&p.z<=100?{...p,cls,label,aria,glyph}:null;
  };
  const here=at(s.x,s.z,'is-here','現在地',
    mode==='down'?'現在地（倒れて動けない）':onFoot?'現在地（徒歩・車体は大破）':'現在地（車両）','▲');
  const hasPos=Number.isFinite(s.x)&&Number.isFinite(s.z);
  const wreck=onFoot?s.evacuationSnapshot?.wreck:null;
  return {
    here,
    wreck:wreck&&(!hasPos||Math.hypot(wreck.x-s.x,wreck.z-s.z)>1.5)?at(wreck.x,wreck.z,'is-wreck','大破車体','大破した車体','車'):null,
    offRange:hasPos&&!here,
  };
}
// HUD location label: towns use the shared settlement boundary, other named
// field sites keep their 21 m label range.
export const fieldLocationContext=s=>settlementAt(s)??
  [...markers,...SEA_ROUTE_MARKERS].find(a=>!['giant','workshop','town'].includes(a.type)&&distance(a,s)<21)??null;
// One place-name rule for the HUD and for the return notice after a district.
export function fieldPlaceName(s){
  if(!s||!Number.isFinite(s.x)||!Number.isFinite(s.z))return '';
  return fieldLocationContext(s)?.name||(s.z>-92?'ロカ街道':s.z>-215?'干海盆・南縁':'干海盆');
}
// Version label for the normal map panel, derived from the existing build
// meta tag instead of a second hard-coded version string.
export function fieldBuildText(build){
  return build?'版 '+build:'';
}
// Normal-screen version label: read the existing build meta tag once.
export function fieldControls(host,callbacks){
  const s=host.state;
  const keys=new Set(),pedals=new Map(),stick={id:null,x:0,y:0};
  const menu=q('#field-menu'),action=q('#field-action'),secondaryAction=q('#field-action-secondary'),turn=q('#field-turn'),hint=q('#field-hint');
  const pad=q('#drive-pad'),thumb=q('#drive-stick'),msg=q('#field-message'),meterUnit=q('#field-meter-unit');
  const buildLabel=q('#field-build'),buildMeta=document.querySelector('meta[name="iron-harbor-build"]');
  if(buildLabel&&buildMeta?.getAttribute)buildLabel.textContent=fieldBuildText(buildMeta.getAttribute('content'));
  let timeout=null,dismissOnTurn=false,open=false,selected=null;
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
    // While PONCO drives, the old hold-W guidance would be wrong.
    if(host.autoDriving){toast('鉄片 ×2 回収　PONCOが工房へ運びます',1800,{untilTurn:true});return;}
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
    return {manualDrive:true,drive:drive||stick.y,steer:steer||stick.x,brake:keys.has('ShiftLeft')||keys.has('ShiftRight')};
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
  action.onclick=()=>{
    if(host.paused)return;
    host.interact();
  };
  secondaryAction.hidden=true;
  function turnFromInput(){
    const wasIdle=s.turnTarget===null;
    host.turnAround();
    // Once the driver acts on the pickup prompt, let the existing return hint take over.
    if(wasIdle&&s.turnTarget!==null&&dismissOnTurn&&!msg.hidden)toast('');
  }
  turn.onclick=()=>{if(!host.paused)turnFromInput()};
  const fastButton=q('#field-fast-travel'),fastNotes=q('#map-fast-status'),fastDetail=q('#map-fast-detail');
  const pinButton=q('#field-pin'),followButton=q('#field-follow');
  const mapMore=q('#map-more'),mapSecondary=q('#map-secondary');
  const guideMode=q('#map-guide-mode'),expeditionMode=q('#map-expedition-mode');
  function setMapMode(mode){
    const guide=mode!=='expedition';
    guideMode.setAttribute('aria-pressed',String(guide));
    expeditionMode.setAttribute('aria-pressed',String(!guide));
    q('#map-guide-panel').hidden=!guide;
    q('#district-links').hidden=guide;
    if(guide&&open)drawMap();
  }
  guideMode.onclick=()=>setMapMode('guide');
  expeditionMode.onclick=()=>setMapMode('expedition');
  function updateFastTravel(id,reason=id?host.fastTravelStatus(id):null){
    if(!id){
      fastButton.disabled=true;
      fastNotes.textContent='';fastNotes.hidden=true;
      fastDetail.textContent='地点を選ぶと、高速移動の条件を表示します。';
      return;
    }
    fastButton.disabled=!!reason;
    const short=fastTravelShort(reason,{turning:s.turnTarget!==null});
    if(short){fastNotes.hidden=false;fastNotes.textContent=short;}
    else{fastNotes.hidden=true;fastNotes.textContent='';}
    // The short condition is beside the action; the full existing explanation
    // stays intact in the secondary panel.
    fastDetail.textContent=fastTravelNote(reason,s.driveProfile,s);
  }
  function syncMapActions(){
    const transfer=q('#map-transfer-route'),actions=q('.map-route-actions');
    const marker=selected?byId[selected]:null;
    transfer.hidden=!marker;
    actions.hidden=!marker;
    transfer.textContent=marker?fieldPlaceName(s)+' → '+marker.name:'';
    fastButton.setAttribute('aria-label',marker?marker.name+'へ高速移動':'高速移動');
    const auto=host.autoGoal??null;
    const view=mapSelectionState(s,selected,byId,auto),follow=mapFollowState(s,arrivalHere(),byId,auto);
    pinButton.disabled=view.pinDisabled;pinButton.textContent=view.sameAsDestination?'案内中':'道案内を出す';
    followButton.disabled=follow.disabled;followButton.hidden=follow.disabled;followButton.textContent=follow.text;
  }
  function choose(id){
    selected=isMapPinMarker(byId[id])?id:null;
    const view=mapSelectionState(s,selected,byId,host.autoGoal??null);
    q('#map-title').textContent=view.title;
    const detail=q('#map-supply');
    if(!selected){
      q('#map-text').textContent=view.text;
      detail.hidden=true;detail.textContent='';
    }else{
      const m=byId[selected],row=ROUTES[selected],stamp=s.survey?.[selected]??0;
      const timberClue=selected==='timber'&&(stamp===1||stamp===2)
        &&new URLSearchParams(location.search).get('basin-link')==='1';
      q('#map-text').textContent=m.trade+(timberClue?' 古い帳面に「北の林道の先に旧水路」とある。今も通れるかは不明。':'');
      const digNote=excavationNote(selected,s);
      detail.hidden=!digNote&&(!row||!s.survey);
      detail.textContent=digNote||(!detail.hidden?row.terrain+' ｜ '+surveyStatus[stamp]
        +'。'+row.note+' 工房で '+MATERIALS[row.material]+' ×'+row.amount+'。':'');
    }
    const chart=q('#chart'),route=chart.querySelector('#map-selected-link');
    const here=mapHereInfo(s).here;
    if(route){
      q('#map-direction-key').hidden=!selected||!here;
      if(selected&&here){
        const pin=mapPoint(byId[selected].x,byId[selected].z);
        for(const [key,value] of Object.entries({x1:here.x,y1:here.z,x2:pin.x,y2:pin.z}))route.setAttribute(key,value);
        route.style.display='';
      }else route.style.display='none';
    }
    updateFastTravel(selected);
    syncMapActions();
    for(const b of document.querySelectorAll('#chart button')){
      const isSelected=b.dataset.id===selected,active=b.dataset.id===view.activeId;
      b.classList.toggle('selected',isSelected);b.setAttribute('aria-pressed',String(isSelected));
      b.classList.toggle('is-destination',active);
      if(active)b.setAttribute('aria-current','true');else b.removeAttribute('aria-current');
    }
  }
  function settings(){
    for(const b of document.querySelectorAll('[data-hour]'))b.setAttribute('aria-pressed',String((s.fixedHour===null&&b.dataset.hour==='auto')||s.fixedHour!==null&&Math.abs(s.fixedHour-Number(b.dataset.hour))<.01));
    for(const b of document.querySelectorAll('[data-tier]'))b.setAttribute('aria-pressed',String(Number(b.dataset.tier)===s.tier));
    q('#field-thermal').setAttribute('aria-pressed',String(s.thermal));
  }
  function setSecondary(show){
    mapSecondary.hidden=!show;
    mapMore.setAttribute('aria-expanded',String(show));
    mapMore.textContent=show?'設定・説明を閉じる':'設定・説明を開く';
    if(show)mapSecondary.scrollTop=0;
  }
  mapMore.onclick=()=>setSecondary(mapSecondary.hidden);
  const mapBearings=['北','北東','東','南東','南','南西','西','北西'];
  // Illustrated landmark pins (ロカ, 積み場): when the picture is retreated
  // from its true map anchor, draw a thin paper-map leader from that anchor to
  // the moved picture. The guide is decorative, unfocusable and never takes
  // pointer input; DOM order and z-index keep it under the pins and the ▲.
  function placePinGuide(chart,anchor,size,move,id){
    const guide=mapAnchorGuide({anchor,size,dx:move.dx,dy:move.dy});
    if(!guide)return;
    const wrap=document.createElement('div');
    wrap.className='map-pin-guide';
    wrap.dataset.id=id;
    wrap.setAttribute('aria-hidden','true');
    const line=document.createElement('i');line.className='map-pin-guide-line';
    const lx=guide.end.x-guide.from.x,ly=guide.end.y-guide.from.y;
    line.style.left=guide.from.x.toFixed(2)+'px';
    line.style.top=guide.from.y.toFixed(2)+'px';
    line.style.width=guide.length.toFixed(2)+'px';
    line.style.transform='rotate('+Math.atan2(ly,lx).toFixed(4)+'rad)';
    const dot=(cls,p)=>{
      const mark=document.createElement('i');mark.className='map-pin-guide-dot '+cls;
      mark.style.left=p.x.toFixed(2)+'px';mark.style.top=p.y.toFixed(2)+'px';
      return mark;
    };
    wrap.append(line,dot('from',guide.from),dot('end',guide.end));
    chart.insertBefore(wrap,chart.querySelector('button')||chart.querySelector('.map-here')||null);
  }
  function clearHereLabels(pins,chart){
    chart.querySelectorAll('.map-pin-guide').forEach(el=>el.remove());
    const box=chart.getBoundingClientRect();
    if(!(box.width>0&&box.height>0))return;
    // Reserve the measured ring + 現在地 tag of every current-location marker.
    const hereBlocked=[];
    for(const mark of chart.querySelectorAll('.map-here')){
      const parts=[...mark.querySelectorAll('b,small')].map(el=>el.getBoundingClientRect())
        .filter(rect=>rect.width>0||rect.height>0);
      if(!parts.length)continue;
      const pad=8;
      hereBlocked.push({
        left:Math.min(...parts.map(rect=>rect.left))-box.left-pad,
        right:Math.max(...parts.map(rect=>rect.right))-box.left+pad,
        top:Math.min(...parts.map(rect=>rect.top))-box.top-pad,
        bottom:Math.max(...parts.map(rect=>rect.bottom))-box.top+pad,
      });
    }
    const chartBox={w:box.width,h:box.height};
    const items=pins.map(button=>{
      const marker=byId[button.dataset.id];
      const art=mapPinArt(marker);
      const fallback=estimatedPinSize(marker);
      const icon={w:button.offsetWidth||fallback.w,h:button.offsetHeight||fallback.h};
      const anchor={x:button.offsetLeft,y:button.offsetTop};
      let label=null,side=null;
      const name=button.querySelector('.map-pin-name');
      if(art&&name){
        const estimate=mapPinNameSize(name.textContent);
        label={w:name.offsetWidth||estimate.w,h:name.offsetHeight||estimate.h};
        side=mapPinNameSide(anchor,icon,label,chartBox);
        button.classList.toggle('name-above',side==='above');
        button.classList.toggle('name-below',side==='below');
      }
      const prefer=button.classList.contains('label-above')?'above':
        button.classList.contains('label-below')?'below':null;
      return {button,marker,anchor,art:!!art,icon,label,side,prefer};
    });
    // All pins (illustrated + text) share one footprint de-overlap pass: the
    // name tag is part of the footprint, so names never stack on each other or
    // on the current-location marker. True anchors and hit boxes stay put.
    const moves=mapPinPlacements(items,{hereBlocked,chart:chartBox});
    moves.forEach((placement,index)=>{
      const item=items[index],button=item.button;
      if(placement.hideName)button.classList.add('name-hidden');
      const move=placement.move;
      if(!move)return;
      button.classList.add('label-clear');
      button.style.setProperty('--label-dx',move.dx.toFixed(2)+'px');
      button.style.setProperty('--label-dy',move.dy.toFixed(2)+'px');
      button.dataset.labelSide=move.side;
      if(item.art)placePinGuide(chart,item.anchor,item.icon,move,item.marker.id);
    });
  }
  function drawMap(){
    // Map uses north-up. Keep the live route distinct from the pin being browsed.
    const sector=Math.floor(s.heading/(Math.PI/4)+.5);
    const here=arrivalHere();
    q('#map-active-route').textContent=mapRouteHeading(s,here,byId,host.autoGoal??null);
    q('#map-vehicle-bearing').textContent='車の向き：'+mapBearings[(sector%8+8)%8];
    const el=q('#chart'),px=x=>mapPoint(x,0).x,pz=z=>mapPoint(0,z).z;
    const point=([x,z])=>px(x)+','+pz(z);
    const lines=roads.map(r=>'<polyline points="'+r.map(point).join(' ')+'" fill="none" stroke="#80562f" stroke-width=".56" stroke-dasharray="1.38 .5"/>').join('');
    el.innerHTML='<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0H54L50 17L24 31L0 27Z" fill="#eeeeda" opacity=".65"/><path d="M0 32Q38 22 36 46Q36 70 0 63Z" fill="#718357" opacity=".56"/><path d="M54 57Q67 48 79 56L100 44V78Q78 70 54 62Z" fill="#739599" opacity=".58"/>'+lines+'<line id="map-selected-link" vector-effect="non-scaling-stroke" stroke="#176477" stroke-width="2.4" stroke-dasharray="6 4" style="display:none"/></svg>';
    const marks=mapHereInfo(s),pins=[];
    for(const m of [...markers,...SEA_ROUTE_MARKERS]){
      if(!isMapPinMarker(m))continue;
      const button=document.createElement('button');button.type='button';button.dataset.id=m.id;
      const stamp=s.survey?.[m.id]??0;
      const info=surveyMarkerInfo(m,stamp);
      button.dataset.stamp=String(stamp);
      const knownRoute=s.survey&&ROUTES[m.id];
      const art=mapPinArt(m);
      if(art){
        // Known illustrated pins use their Astra asset paired with the short
        // katakana place name. The tag is decorative; the button's aria-label
        // and the selection card carry the readable name and survey details.
        button.classList.add('map-pin-art');
        button.setAttribute('aria-label',m.name);
        const icon=document.createElement('img');
        icon.className='map-pin-icon';
        icon.src=art.src;
        icon.width=art.size;icon.height=art.size;
        icon.alt='';icon.setAttribute('aria-hidden','true');
        const name=document.createElement('span');
        name.className='map-pin-name';
        name.setAttribute('aria-hidden','true');
        name.textContent=m.name;
        button.append(icon,name);
      }else{
        button.textContent=info.label;
      }
      if(knownRoute){
        button.setAttribute('aria-label',info.ariaLabel);
        // Illustrated pins stay picture-only: the place name, terrain and
        // survey status are read out and shown in the selection card instead
        // of adding a text line that would enlarge the 36px hit area.
        if(!art){
          const subtitle=document.createElement('small');
          subtitle.className='route-marker-info';
          subtitle.textContent=info.subtitle;
          button.append(subtitle);
        }
      }
      button.style.left=px(m.x)+(m.type==='sea-route'?-6:m.id==='relay'?-3:m.id==='salvage'?10:0)+'%';
      button.style.top=pz(m.z)+(m.type==='sea-route'?19:m.id==='relay'?-15:m.id==='salvage'?3:0)+'%';
      const labelSide=mapLabelSide(marks.here,m);
      if(labelSide)button.classList.add('label-'+labelSide);
      button.onclick=()=>choose(m.id);el.append(button);pins.push(button);
    }
    // The current location matches the legend's ▲. Place it after the pin
    // buttons so a settlement pin at the same spot never covers it.
    const placeHere=item=>{
      if(!item)return;
      const mark=document.createElement('div');
      mark.className='map-here '+item.cls+(mapHereTagSide(item.x)==='left'?' here-tag-left':'');
      mark.style.left=item.x+'%';mark.style.top=item.z+'%';
      mark.setAttribute('role','img');mark.setAttribute('aria-label',item.aria);
      const glyph=document.createElement('b');glyph.setAttribute('aria-hidden','true');glyph.textContent=item.glyph;
      const tag=document.createElement('small');tag.setAttribute('aria-hidden','true');tag.textContent=item.label;
      mark.append(glyph,tag);el.append(mark);
    };
    placeHere(marks.here);placeHere(marks.wreck);
    clearHereLabels(pins,el);
    if(marks.offRange){
      const note=document.createElement('p');note.className='map-offrange';
      note.textContent='現在地は地図の範囲外';el.append(note);
    }
    choose(selected);
    const count=Object.values(s.survey??{}).filter(stamp=>stamp===2).length;
    q('#field-route-stamps').textContent=s.survey?count+'/'+Object.keys(ROUTES).length:'';
    q('#field-delivered').textContent=Object.keys(s.delivered).length?'工房の受取：'+Object.entries(s.delivered).map(([k,n])=>k+' ×'+n).join('　'):'';
  }
  // Reflow without losing the candidate the player is browsing.
  window.addEventListener('resize',()=>{if(open)drawMap();});
  let mapOpener=null,mapKeyboard=false;
  const mapCueKey='iron-harbor:map-seen:v1';
  let seenMap=false;
  try{seenMap=localStorage.getItem(mapCueKey)==='1';}catch{}
  function markMapSeen(){
    mapToggle.classList.remove('map-discovery');
    if(!seenMap){
      seenMap=true;
      try{localStorage.setItem(mapCueKey,'1');}catch{}
    }
  }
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
    if(want){
      markMapSeen();
      selected=mapDestinationId(s,byId);
      setMapMode('guide');
      menu.scrollTop=0;toast('');setSecondary(false);
    }
    if(want){drawMap();settings();q('#field-close').focus({preventScroll:true})}
    else{
      const opener=mapOpener?.isConnected&&mapOpener.getClientRects().length&&!mapOpener.disabled?mapOpener:mapToggle;
      opener.focus({preventScroll:true});
      if(touched&&!mapKeyboard&&!keyboard)opener.blur();
      mapOpener=null;mapKeyboard=false;
    }
  }
  const mapToggle=q('#field-map-toggle'),mapClose=q('#field-close');
  const fieldView=installFieldView(q('#field-view'),{
    externalSeat:()=>s.crewView==='turret'&&!s.townSeat&&!s.tier&&!host.paused,
    onChange:release
  });
  if(!seenMap&&!s.destination)mapToggle.classList.add('map-discovery');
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
  addSecondTouch(action,()=>{
    if(host.paused)return false;
    return fieldPrimaryAction(s,actionFor(s))?.type==='workshop';
  });
  // At the first pickup the player still holds the forward pedal as instructed.
  // The highlighted turn must accept the other thumb without releasing it.
  addSecondTouch(turn,()=>!host.paused&&s.hold==='salvage'&&s.turnTarget===null&&turn.classList.contains('ready'));
  pinButton.onclick=()=>{
    if(!open||!selected||pinButton.disabled)return;
    const marker=byId[selected];
    if(!isMapPinMarker(marker)||!navigate(s,selected))return;
    showMenu(false);
  };
  fastButton.onclick=()=>{
    if(!open||!selected)return;
    const r=host.fastTravel(selected);
    if(!r.marker){updateFastTravel(selected,r.reason);return}
    transferArrival=!s.atHome&&s.stage==='salvage'?r.marker:null;
    showMenu(false);
    toast(r.marker.name+'に到着'+(s.fastTravelDockPending?'。積荷は未納品':''));
  };
  followButton.onclick=()=>{
    if(!open||followButton.disabled)return;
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
      const tabbable=[...menu.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),summary,[tabindex]')]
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
    fieldView.tick();
    const here=arrivalHere();
    const auto=host.autoGoal??null;
    const nav=fieldNavigation(s,here,auto);
    const route=fieldRouteDisplay(s,here,auto);
    const m=nav.marker;
    const interactNow=actionFor(s);
    const actionNow=fieldPrimaryAction(s,interactNow);
    const newKey=nav.active?nav.marker.id+':'+s.stage+':'+s.destination:'none:'+s.stage;
    if(newKey!==lastKey||prev+1/9<s.time||prev>s.time){
      prev=s.time;lastKey=newKey;
      waypoint=nav.active?(pathTo(s,m)[0]||m):null;
    }
    const arrow=nav.active&&waypoint?headingError(s,waypoint):0;
    q('#field-arrow').style.transform='rotate('+arrow+'rad)';
    q('#field-route').classList.toggle('arrived',route.arrived);
    q('#field-route').classList.toggle('no-destination',!nav.active);
    const dial=q('#field-route .dial'),metric=q('#field-route .metric');
    if(dial)dial.hidden=!nav.active;
    if(metric)metric.hidden=!nav.active;
    const loc=fieldPlaceName(s);
    const time=Math.floor(s.hour*60);
    const txt=String(Math.floor(time/60)).padStart(2,'0')+':'+String(time%60).padStart(2,'0');
    setText(q('#field-location'),loc+'　'+txt);
    setText(q('#field-goal'),route.goal);
    setText(q('#field-meters'),route.meters);
    meterUnit.hidden=!route.unit;
    setText(q('#speed-number'),String(displayedSpeedKmh(s.speed)));
    setText(q('#field-ground'),surfaces[s.surface]?.name+(s.thermal?'　赤外線':''));
    action.hidden=!actionNow;
    const smallStairs=actionNow?.type==='workshop'&&interactNow?.marker?.id==='workshop'&&
      !s.fastTravelDockPending&&!s.disabled&&!s.tier&&(s.evacuationMode??'vehicle')==='vehicle';
    if(action.classList.toggle('local-stairs',!!smallStairs)){
      if(!action.querySelector('svg'))action.innerHTML='<svg aria-hidden="true" viewBox="0 0 32 32"><path d="M4 7h8v7h7v7h8v5H5M25 8v8m-4-4 4 4 4-4"/></svg>';
      action.setAttribute('aria-label',actionNow.label);
      action.title=actionNow.label+(touched?'':' (E)');
    }else{
      action.removeAttribute('aria-label');action.removeAttribute('title');
      if(actionNow)setText(action,touched?actionNow.label:actionNow.label+'　E');
    }
    secondaryAction.hidden=true;
    const hintState=fieldHint(s,{touched,arrow,actionNow:interactNow,autoDriving:!!host.autoDriving,pressForwardAgain});
    const {next,atBase,waiting,stoppedByObstacle}=hintState;
    hint.classList.toggle('yard-guide',atBase&&!s.destination&&!s.tier&&!s.disabled);
    turn.classList.toggle('ready',waiting&&!stoppedByObstacle);
    const quietYard=atBase&&s.stage==='outbound'&&!s.destination&&!s.tier&&!s.disabled&&
      !s.fastTravelDockPending&&!stoppedByObstacle&&!waiting&&!host.autoDriving&&
      (s.evacuationMode??'vehicle')==='vehicle'&&(!interactNow||smallStairs)&&
      (touched||!document.querySelector('.first-manual-drive'));
    const showHint=!quietYard&&fieldHintVisible(next,actionNow);
    hint.hidden=!showHint;if(showHint)setText(hint,next);
    q('#field-scope').hidden=!s.tier;
    if(s.tier)setText(q('#field-optic'),(s.scenic?'峠の巨影　':'')+(s.tier===1?'望遠':'精密')+(s.thermal?' / IR':''));
    turn.style.opacity=s.turnTarget===null?'1':'.59';
  }
  return {toast,clearToast(expected){if(msg.textContent===expected)toast('');},salvageReceipt,release,input,update,showMenu};
}

