// Isolated candidate: approach the existing 瓦礫の海 (wreck-sea) shallow portal
// along the existing east road and open the same district scene used by the map.
// The player stops on the existing road (the derived approach point), not in
// the shallows; closing the scene returns to that same road position.
// The drive-through option instead lets the vehicle cross the short, existing
// rough shallows to the portal. Neither option moves the parent or changes saves.
import {SEA_ROUTES,SEA_ROUTE_MARKERS} from './sea-routes.js';
import {roads,isBlocked,terrainAt} from './world.js';
import {DISTRICTS} from '../integration/districts.js';
import {normalizeVehicle} from '../docs/leaf-route-20261227/leaf-short-drive.js';
import {
  claimGroundEntrance,releaseGroundEntrance,publishGroundEntrance,groundEntranceAllowed,
} from './ground-entrance-priority.js';

export const RUBBLE_ROAD_SWITCH='rubble-road';
export const RUBBLE_GROUND_ENTRANCE_ID='rubble-road';
export const RUBBLE_ROUTE_ID='wreck-sea';
export const RUBBLE_DISTRICT_ID='rubble';
export const RUBBLE_ENTRY_SPEED=1.2;
export const RUBBLE_TANK_RADIUS=1.75;
// Stopping window around the existing road point, derived from the existing
// portal radius (7 / 2). This is not a new world coordinate.
export const RUBBLE_STOP_RADIUS=3.5;
export const RUBBLE_ENTRY_LABEL='瓦礫の海へ入る';
export const RUBBLE_RETURN_LABEL='道路へ戻る';
export const RUBBLE_SCENE_ROOT=new URL('../docs/regions-20261226/',import.meta.url);
export const RUBBLE_DISTRICT=DISTRICTS[RUBBLE_DISTRICT_ID];
export const RUBBLE_ROAD_ARRIVAL_SWITCH='rubble-road-arrival';
export const RUBBLE_ROAD_ARRIVAL_VALUE='road';
export const RUBBLE_SCENE_URL=rubbleSceneUrl();
// The explicit road entrance only: same existing scene URL plus one fixed
// local argument. Normal map entry keeps RUBBLE_SCENE_URL (no query) untouched.
export const RUBBLE_ROAD_SCENE_URL=rubbleRoadSceneUrl();

function rubbleRoadSceneUrl(){
  if(!RUBBLE_SCENE_URL)return null;
  const url=new URL(RUBBLE_SCENE_URL.href);
  url.searchParams.set(RUBBLE_ROAD_ARRIVAL_SWITCH,RUBBLE_ROAD_ARRIVAL_VALUE);
  return url;
}

function rubbleSceneUrl(){
  const data=DISTRICTS[RUBBLE_DISTRICT_ID];
  return data?.src?new URL(data.src,RUBBLE_SCENE_ROOT):null;
}

// Nearest point on any existing road polyline. Used only to verify that the
// existing portal can be reached from a real road; it never invents a point.
export function nearestRoadPoint(x,z,roadList=roads){
  let best=null;
  for(const road of roadList){
    for(let i=1;i<road.length;i++){
      const [ax,az]=road[i-1],[bx,bz]=road[i];
      const dx=bx-ax,dz=bz-az,span=dx*dx+dz*dz;
      const u=span?Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/span)):0;
      const px=ax+dx*u,pz=az+dz*u,distance=Math.hypot(x-px,z-pz);
      if(!best||distance<best.distance)best={x:px,z:pz,distance};
    }
  }
  return best;
}

// Straight approach from the nearest road point to the portal, using the same
// tank clearance as normal driving (treads may cross low rocks and prop debris).
export function corridorClear(from,to,{
  blocked=isBlocked,radius=RUBBLE_TANK_RADIUS,steps=24,
}={}){
  if(!from||!to||!(steps>0))return false;
  for(let i=0;i<=steps;i++){
    const f=i/steps,x=from.x+(to.x-from.x)*f,z=from.z+(to.z-from.z)*f;
    if(blocked(x,z,radius,{treads:true,ignoreRails:true}))return false;
  }
  return true;
}

export function resolveRubbleApproach({
  route=SEA_ROUTES[RUBBLE_ROUTE_ID],
  roadList=roads,
  blocked=isBlocked,
}={}){
  const portal=route?.portal;
  if(!portal||!Number.isFinite(portal.x)||!Number.isFinite(portal.z)||!(portal.r>0))return null;
  if(!Array.isArray(roadList)||!roadList.length)return null;
  if(blocked(portal.x,portal.z,RUBBLE_TANK_RADIUS,{treads:true,ignoreRails:true}))return null;
  const road=nearestRoadPoint(portal.x,portal.z,roadList);
  if(!road||!(road.distance<=portal.r*2))return null;
  if(!corridorClear(road,portal,{blocked}))return null;
  return Object.freeze({
    portal,
    road:Object.freeze({x:road.x,z:road.z}),
    distance:road.distance,
    stopRadius:portal.r/2,
    corridor:Object.freeze([Object.freeze({x:road.x,z:road.z}),Object.freeze({x:portal.x,z:portal.z})]),
  });
}

// Resolved only from the existing field definitions. If the route cannot be
// verified from them, this is null and the entry action stays unavailable.
export const RUBBLE_ROAD_APPROACH=resolveRubbleApproach();

const marker=SEA_ROUTE_MARKERS.find(m=>m.id===RUBBLE_ROUTE_ID)??null;

// The actual drive-through reuses the road end and the shallow portal. The
// smaller gate prevents triggering from a glancing pass along the old road.
export const RUBBLE_ROUGH_GATE_RADIUS=2.8;
const ROUGH_ARM_DISTANCE=3.4, ROUGH_HALF_WIDTH=3.8;
export function createRubbleDriveWatch(){
  return {last:null,armed:false,entered:false,ready:false,position:null};
}
function roughProjection(point,approach){
  const from=approach.road,to=approach.portal;
  const dx=to.x-from.x,dz=to.z-from.z,length=Math.hypot(dx,dz);
  if(!(length>ROUGH_ARM_DISTANCE+RUBBLE_ROUGH_GATE_RADIUS)||
     !Number.isFinite(point?.x)||!Number.isFinite(point?.z))return null;
  const rx=point.x-from.x,rz=point.z-from.z;
  return {
    along:(rx*dx+rz*dz)/length,cross:Math.abs(rx*dz-rz*dx)/length,length,
    roadDistance:Math.hypot(rx,rz),gateDistance:Math.hypot(point.x-to.x,point.z-to.z),
  };
}

// Observe actual step positions, never predicted coordinates. After entering,
// require driving back to the road-side start before this route can open again.
export function observeRubbleDrive(watch,state,dt,{approach=RUBBLE_ROAD_APPROACH}={}){
  if(!watch)return false;
  watch.ready=false;
  const p=approach&&roughProjection(state,approach);
  if(!p){watch.last=null;watch.armed=false;return false;}
  const prev=watch.last;
  watch.last={x:state.x,z:state.z,along:p.along};
  watch.position=p;
  if(prev&&Math.hypot(state.x-prev.x,state.z-prev.z)>Math.max(.65,22*(Number.isFinite(dt)&&dt>0?dt:1/60)*1.25+.05)){
    watch.armed=false;return false;
  }
  const onLane=p.cross<=ROUGH_HALF_WIDTH&&p.along>=-ROUGH_ARM_DISTANCE&&
    p.along<=p.length+RUBBLE_ROUGH_GATE_RADIUS;
  if(!onLane){watch.armed=false;return false;}
  if(p.roadDistance<=ROUGH_ARM_DISTANCE){
    watch.armed=true;watch.entered=false;
  }
  watch.ready=!!(watch.armed&&!watch.entered&&prev&&p.along-prev.along>.002&&state.speed>0
    &&p.gateDistance<=RUBBLE_ROUGH_GATE_RADIUS);
  return watch.ready;
}

export function rubbleDriveThroughEntry(state,watch,{
  approach=RUBBLE_ROAD_APPROACH,blocked=isBlocked,paused=false,opening=false,autoDriving=false,
}={}){
  if(!approach||!watch?.ready||!state||paused||opening||autoDriving||!marker)return null;
  if(state.disabled||state.townSeat||state.tier||state.thermal||state.turnTarget!=null||
    (state.evacuationMode&&state.evacuationMode!=='vehicle'))return null;
  const p=roughProjection(state,approach);
  if(!p||p.gateDistance>RUBBLE_ROUGH_GATE_RADIUS||
    terrainAt(state.x,state.z).type==='road'||blocked(state.x,state.z,RUBBLE_TANK_RADIUS,{treads:true})||
    !corridorClear(approach.road,approach.portal,{blocked}))return null;
  return Object.freeze({type:'rubble-road-drive-through',label:RUBBLE_ENTRY_LABEL,
    returnLabel:RUBBLE_RETURN_LABEL,districtId:RUBBLE_DISTRICT_ID,scene:RUBBLE_DISTRICT.src,
    marker,portal:approach.portal,road:approach.road});
}


// Eligibility is limited to the existing road approach point: the player
// must have driven along the existing road, stopped on its surface, stayed
// drivable and kept clear of existing walls, and the existing portal must
// remain reachable through the verified corridor. Merely selecting the
// Asase pin on the map never satisfies this.
export function rubbleRoadEntry(state,{
  paused=false,
  opening=false,
  blocked=isBlocked,
  approach=RUBBLE_ROAD_APPROACH,
}={}){
  if(!approach||paused||opening)return null;
  if(!state||!Number.isFinite(state.x)||!Number.isFinite(state.z)||!Number.isFinite(state.speed))return null;
  if(state.evacuationMode&&state.evacuationMode!=='vehicle')return null;
  if(state.disabled||state.turnTarget!==null)return null;
  if(Math.abs(state.speed)>=RUBBLE_ENTRY_SPEED)return null;
  const portal=approach.portal,road=approach.road;
  if(!portal||!Number.isFinite(portal.x)||!Number.isFinite(portal.z)||!(portal.r>0))return null;
  if(!road||!Number.isFinite(road.x)||!Number.isFinite(road.z))return null;
  const stopRadius=Number.isFinite(approach.stopRadius)?approach.stopRadius:RUBBLE_STOP_RADIUS;
  if(!(stopRadius>0))return null;
  // Stop on the original road, not in the shallows around the portal.
  if(Math.hypot(state.x-road.x,state.z-road.z)>stopRadius)return null;
  if(terrainAt(state.x,state.z).type!=='road')return null;
  if(blocked(state.x,state.z,RUBBLE_TANK_RADIUS,{treads:true,ignoreRails:true}))return null;
  // The portal definition stays untouched; only its verified reachability
  // from the road under the current obstacles is checked. If it cannot be
  // reached, offer no entry/arrival display at all.
  if(blocked(portal.x,portal.z,RUBBLE_TANK_RADIUS,{treads:true,ignoreRails:true}))return null;
  if(!corridorClear(road,portal,{blocked}))return null;
  if(!marker)return null;
  return Object.freeze({
    type:'rubble-road-enter',
    label:RUBBLE_ENTRY_LABEL,
    returnLabel:RUBBLE_RETURN_LABEL,
    districtId:RUBBLE_DISTRICT_ID,
    scene:RUBBLE_DISTRICT.src,
    marker,
    portal,
    road:Object.freeze({x:road.x,z:road.z}),
  });
}

const STYLE='#rubble-road-ground{position:fixed;z-index:49;bottom:calc(max(12px, env(safe-area-inset-bottom)) + 68px);left:50%;transform:translateX(-50%);background:#bfd4d0;color:#1c2826;border:1px solid #eef2d8;border-radius:7px;padding:10px 12px;min-height:47px;white-space:nowrap;font:700 14px/1.16 system-ui,sans-serif;touch-action:manipulation;}'+
  '#rubble-road-ground[hidden]{display:none!important}'+
  // Short landscape touch screens: keep the real press target at least 44px
  // tall and above the existing central turn button, instruments, pedals and
  // drive pad. Styling only; eligibility still comes from rubbleRoadEntry().
  '@media (orientation:landscape) and (max-height:495px) and (pointer:coarse),'+
  '(orientation:landscape) and (max-height:495px) and (max-width:700px){'+
  '#rubble-road-ground{bottom:calc(var(--bot,max(13px,env(safe-area-inset-bottom))) + 62px);display:inline-flex;align-items:center;gap:7px;max-width:calc(100vw - 2 * max(var(--left,12px),var(--right,12px)));min-height:44px;padding:6px 11px 6px 10px;background:linear-gradient(180deg,#315c61f5,#213f42f7);color:#f4e7c8;border:1px solid #cbb086;border-left:4px solid #efb459;border-radius:3px;box-shadow:inset 0 1px #fff1cf2e,0 2px 6px #0a151266;text-shadow:0 1px 2px #0b1b1d;font-size:13px;line-height:1.15;letter-spacing:.02em}'+
  '#rubble-road-ground::before{content:"アサセ";flex:none;padding:2px 5px;border:1px solid #d8bf95a8;border-radius:2px;background:#193234cc;color:#f2ddb3;font-size:10px;line-height:1;letter-spacing:.08em}'+
  '#rubble-road-ground::after{content:"";flex:none;width:7px;height:7px;border-top:2px solid #ffd98b;border-right:2px solid #ffd98b;transform:rotate(45deg)}'+
  '#rubble-road-ground:active{background:linear-gradient(180deg,#25494df5,#162d30f7);border-color:#ffd98b;transform:translate(-50%,1px)}'+
  '}'+
  '@media (orientation:landscape) and (max-height:495px) and (max-width:430px){#rubble-road-ground::before{display:none}}';

// Uses the existing map district dialog and its scene URL/title. The field is
// paused, never moved, and resumes at the same road position when the dialog
// closes. While it is open from the road, both exit labels say "道路へ戻る";
// the previous label (used by the normal map path) is restored on close.
function sceneDocumentReady(child){
  if(!child||typeof child.querySelector!=='function')return false;
  try{return Boolean(child.querySelector('#field-view')||child.querySelector('#backToGuide'));}catch{return false;}
}

export function mountRubbleRoadEntry(host,{
  document:doc=globalThis.document,window:win=globalThis,driveThrough=false,
}={}){
  if(!doc||!host||!RUBBLE_DISTRICT?.src||!RUBBLE_SCENE_URL)return ()=>{};
  let live=null,opening=false,closeLabel=null;
  const driveWatch=driveThrough?createRubbleDriveWatch():null;
  const dialog=doc.querySelector('#district-view');
  const heading=doc.querySelector('#district-title');
  const slot=dialog?.querySelector('.district-scene');
  const close=doc.querySelector('#district-close');
  const hud=doc.querySelector('#field-hud');
  const aux=doc.querySelector('.adventure-tools');
  let occluded=null;

  // While the district dialog covers the field, the existing HUD and its tools
  // stay out of reach. On exit restore only what was there before opening.
  function occlude(){
    if(occluded)return;
    occluded={hud:Boolean(hud?.inert),aux:Boolean(aux?.inert)};
    if(hud)hud.inert=true;
    if(aux)aux.inert=true;
  }
  function unocclude(){
    if(!occluded)return;
    if(hud)hud.inert=occluded.hud;
    if(aux)aux.inert=occluded.aux;
    occluded=null;
  }

  const style=driveThrough?null:doc.createElement('style');
  const act=driveThrough?null:doc.createElement('button');
  if(act){
    style.textContent=STYLE;doc.head.append(style);
    act.id='rubble-road-ground';act.type='button';act.hidden=true;act.textContent=RUBBLE_ENTRY_LABEL;
    act.setAttribute?.('aria-label',RUBBLE_ENTRY_LABEL);
    doc.body.append(act);
  }

  function focusField(){
    const field=doc.querySelector('#field-view');
    if(!field)return;
    if(field.getAttribute?.('tabindex')===null)field.setAttribute?.('tabindex','-1');
    field.focus?.({preventScroll:true});
  }

  function restoreCloseLabel(){
    if(close&&closeLabel!==null&&close.textContent!==closeLabel)close.textContent=closeLabel;
    closeLabel=null;
  }

  function finish(){
    if(!live)return;
    const frame=live.frame;
    live=null;opening=false;
    releaseGroundEntrance(host,RUBBLE_GROUND_ENTRANCE_ID);
    delete frame.ironHarborRubbleCargo;
    if(frame.isConnected)frame.remove?.();
    restoreCloseLabel();
    unocclude();
    host.setPaused(false);
    // Restore focus only to the entrance button that exists and is offered
    // again at the unchanged stop position/heading. If the entry is no longer
    // offered (e.g. the salt entrance holds ground priority at a different
    // spot, the state left the stop point, or the button was removed), do not
    // fall back to a previous focus target such as the nearby leaf-route
    // button, the map button or document.body.
    if(driveThrough){
      driveWatch.ready=false;
      publishGroundEntrance(host,RUBBLE_GROUND_ENTRANCE_ID,{eligible:false});
      if(!dialog?.open)focusField();
    }else{
      const entry=canEnter();
      act.hidden=!entry;
      if(!act.hidden&&act.isConnected)act.focus?.({preventScroll:true});
    }
  }

  // An unreadable scene must leave the player on the original road exactly as
  // before: close the dialog, drop the frame, resume without touching state,
  // speed, heading or obstacle definitions.
  function failed(){
    if(!live)return;
    finish();
    if(dialog?.open)dialog.close();
    if(driveThrough)focusField();
    host.toast?.('瓦礫の海を読み込めませんでした。現在地はそのままです。',3200);
  }

  function canEnter(){
    const conditions={paused:!!host.paused,opening:!!live||opening||!!dialog?.open,
      blocked:host.isBlocked??isBlocked,autoDriving:!!host.autoDriving};
    const entry=driveThrough
      ?rubbleDriveThroughEntry(host.state,driveWatch,conditions)
      :rubbleRoadEntry(host.state,conditions);
    // Share the real road-stop footprint derived from the existing approach
    // (nearest point on the existing road and portal.r/2) with the other
    // ground entrances. No new coordinate is created here.
    const approach=RUBBLE_ROAD_APPROACH;
    const road=driveThrough?approach?.portal:approach?.road;
    const stopRadius=driveThrough?RUBBLE_ROUGH_GATE_RADIUS:approach?.stopRadius;
    const spot=road&&Number.isFinite(road.x)&&Number.isFinite(road.z)&&stopRadius>0
      ?{x:road.x,z:road.z,r:stopRadius}
      :null;
    publishGroundEntrance(host,RUBBLE_GROUND_ENTRANCE_ID,{eligible:Boolean(entry),spot});
    if(!entry||!groundEntranceAllowed(host,RUBBLE_GROUND_ENTRANCE_ID))return null;
    return entry;
  }

  function begin(){
    if(opening||live||dialog?.open||!dialog||!slot)return false;
    const entry=canEnter();
    if(!entry)return false;
    if(!claimGroundEntrance(host,RUBBLE_GROUND_ENTRANCE_ID))return false;
    opening=true;
    if(driveThrough){driveWatch.entered=true;driveWatch.ready=false;host.state.speed=0;host.state.steering=0;host.state.drift=0;}
    else act.hidden=true;
    closeLabel=close?close.textContent:null;
    if(close)close.textContent=RUBBLE_RETURN_LABEL;
    heading.textContent=RUBBLE_DISTRICT.name;
    const frame=doc.createElement('iframe');
    frame.title=RUBBLE_DISTRICT.name;frame.allow='fullscreen';
    frame.addEventListener('load',()=>{
      if(!live||live.frame!==frame)return;
      let child=null;
      try{child=frame.contentDocument;}catch{child=null;}
      if(!sceneDocumentReady(child)){failed();return;}
      try{
        // Only this road-arrival path: never expose the child's prototype
        // title; the existing district title is reused below on load.
        if(child&&'title' in child)child.title=RUBBLE_DISTRICT.name;
        const back=child.querySelector('#backToGuide');
        if(back){
          back.textContent=RUBBLE_RETURN_LABEL;
          back.addEventListener('click',e=>{e.preventDefault();if(dialog.open)dialog.close();});
        }
        if(driveThrough)frame.contentWindow?.focus?.();
        child.addEventListener('keydown',e=>{
          if(e.key==='Escape'&&(e.shiftKey||e.ctrlKey)){e.preventDefault();if(dialog.open)dialog.close();}
        });
      }catch{}
    });
    frame.addEventListener('error',()=>{if(live&&live.frame===frame)failed();});
    // Road entry passes the one explicit arrival switch to the existing child.
    const destination=new URL(RUBBLE_ROAD_SCENE_URL);
    if(driveThrough){
      const cargo=host.adventure?.rubbleCargo;
      if(cargo)frame.ironHarborRubbleCargo=Object.freeze({
        available:()=>live?.frame===frame&&cargo.available(),
        collect:()=>live?.frame===frame&&cargo.collect(),
      });
      const v=normalizeVehicle(host.state.driveProfile);
      destination.searchParams.set('rubble-vehicle','1');
      for(const key of ['chassis','armor','front'])destination.searchParams.set(key,v[key]);
      const engine=host.state.driveProfile?.engine;
      if(['stock','compact','torque'].includes(engine))destination.searchParams.set('engine',engine);
    }
    frame.src=destination.href;
    live={frame};
    occlude();
    slot.append(frame);
    host.setPaused(true);
    dialog.showModal();
    close?.focus?.({preventScroll:true});
    opening=false;
    return true;
  }

  function openFromGround(){
    if(host.paused&&!live)return;
    begin();
  }

  const onKey=e=>{
    if(e.code!=='KeyE'||e.repeat||e.altKey||e.ctrlKey||e.metaKey)return;
    if(!canEnter())return;
    e.preventDefault();e.stopImmediatePropagation?.();
    begin();
  };
  const onCloseClick=()=>{if(live&&dialog?.open)dialog.close();};
  const offRender=driveThrough?null:host.on?.('render',()=>{
    const entry=canEnter();
    act.hidden=!entry;
    if(entry&&act.textContent!==entry.label)act.textContent=entry.label;
  });
  const offStep=driveThrough?host.on?.('step',({state,dt}={})=>{
    if(live||opening)return;
    if(observeRubbleDrive(driveWatch,state,dt)&&begin())return;
    publishGroundEntrance(host,RUBBLE_GROUND_ENTRANCE_ID,{eligible:false});
  }):null;
  act?.addEventListener('click',openFromGround);
  close?.addEventListener('click',onCloseClick);
  dialog?.addEventListener('close',finish);
  if(!driveThrough)win.addEventListener('keydown',onKey,true);

  return ()=>{
    offRender?.();offStep?.();
    if(!driveThrough)win.removeEventListener('keydown',onKey,true);
    act?.removeEventListener('click',openFromGround);
    close?.removeEventListener('click',onCloseClick);
    dialog?.removeEventListener('close',finish);
    if(live){const frame=live.frame;live=null;opening=false;releaseGroundEntrance(host,RUBBLE_GROUND_ENTRANCE_ID);delete frame.ironHarborRubbleCargo;frame.remove?.();if(dialog?.open)dialog.close();unocclude();host.setPaused(false);}
    else releaseGroundEntrance(host,RUBBLE_GROUND_ENTRANCE_ID);
    publishGroundEntrance(host,RUBBLE_GROUND_ENTRANCE_ID,{eligible:false});
    restoreCloseLabel();
    act?.remove?.();style?.remove?.();
  };
}

export function installRubbleRoadEntry(host,options){
  return mountRubbleRoadEntry(host,options);
}
