import * as T from '../03_field/vendor/three.module.min.js';
import {ROOMS,passage,annexStage} from '../03_field/hearth-town-routes.js';
import {townLandings,townTransit} from '../03_field/hearth-town-transit.js';
import {makeTownRoom} from '../03_field/hearth-town-art.js';
import {loadTownRen,REN_WALK_SPEED} from '../03_field/hearth-town-ren.js';
import {TOWN_LINE_SLOTS,pickTownLineSlot} from '../03_field/hearth-town-line-slot.js';
// Optional overlay, owns its renderer or borrows an existing renderer via draw().
// No inventory or quest writes. Actual garden and actual workbench are host callbacks.
export function createTownTour(parent,{onGarden,onHall,onWorkshop,onDrive,onGuild,progress=()=>({}),onLocation=()=>{},externalDraw=false}={}){
 const wrap=document.createElement('section');wrap.className='sector-tour';wrap.hidden=true;wrap.setAttribute('aria-label','ロカを歩く');if(externalDraw)wrap.style.background='transparent';
 wrap.innerHTML='<canvas class="sector-view" aria-label="地下街の風景"></canvas><header><small></small><strong></strong></header><div class="sector-hint" role="status"></div><div class="sector-walk"><button data-sector-step="-1" aria-label="前へ進む">前進</button><button data-sector-step="1" aria-label="後退">後退</button></div><button class="sector-map-toggle" aria-expanded="false" aria-controls="hearth-town-map">町内移動</button><nav id="hearth-town-map" class="sector-map" aria-label="町内ファストトラベル" hidden><div class="sector-map-head"><strong>町内ファストトラベル</strong><span class="sector-map-here"><span class="sector-map-district"></span><span class="sector-map-now"></span></span></div><div class="sector-map-stops"></div><p>徒歩で移動 • 車両は移動しません</p></nav>';
 parent.append(wrap);const cv=wrap.querySelector('canvas'),toggle=wrap.querySelector('.sector-map-toggle'),map=wrap.querySelector('.sector-map'),msg=wrap.querySelector('.sector-hint');
 const door=document.createElement('button');door.type='button';door.className='sector-door';door.hidden=true;door.setAttribute('aria-label','近くの通路へ');wrap.append(door);
 door.style.cssText='position:absolute;bottom:calc(var(--bottom) + 53px);right:var(--right);max-width:70%;background:#203d43e8;font-size:12px;min-height:42px';let nextDoor=null;
 // The guild counter is a real room in the town; its board opens from that doorway only.
 const guildBtn=document.createElement('button');guildBtn.type='button';guildBtn.className='sector-guild';guildBtn.hidden=true;
 guildBtn.textContent='賞金掲示板';guildBtn.setAttribute('aria-label','ハンターギルドの賞金掲示板を開く');wrap.append(guildBtn);
 guildBtn.style.cssText='position:absolute;top:calc(max(12px,env(safe-area-inset-top)) + 74px);left:var(--left);background:#203d43e8;font-size:12px;min-height:42px';
 let id='garage',room=null,ren=null,pose=null,handle=0,old=0,axis=0,last=0,t=0,drag=null,walkFinger=null,walkButton=null,w=0,h=0,dropped=false,stageHint=false,walkHintSeen=false;const keys=new Set();
 const listeners=[];const on=(e,k,f,opt)=>{e.addEventListener(k,f,opt);listeners.push(()=>e.removeEventListener(k,f,opt));};
 const style=document.createElement('link');style.rel='stylesheet';style.href=new URL('./hearth-town-tour.css',import.meta.url).href;
 document.head.append(style);
 const releasedRoom=key=>Boolean(ROOMS[key]&&!ROOMS[key].external);
 let model=null,modelRequest=null;
 const ambient=document.createElement('div');ambient.className='town-ambient-line';ambient.dataset.slot=TOWN_LINE_SLOTS[0];
 ambient.setAttribute('role','status');ambient.setAttribute('aria-live','polite');wrap.append(ambient);
 function warmRen(){
  if(modelRequest)return;
  wrap.dataset.renTown='loading';
  modelRequest=loadTownRen().then(actor=>{
    model=actor;wrap.dataset.renTown='ready';
  }).catch(err=>{wrap.dataset.renTown='fallback';console.warn('Ren town asset unavailable',err);});
 }
 let menuOrigin=null,landscape=matchMedia('(orientation: landscape)').matches;
 function stopMotion(){const heldFinger=walkFinger,heldButton=walkButton,dragFinger=drag?.id;axis=0;walkFinger=null;walkButton=null;drag=null;keys.clear();
  // A finger held across a menu open/close must not keep pointer capture on
  // the hidden control; the next walk or look needs a fresh press.
  if(heldFinger!==null&&heldButton?.hasPointerCapture?.(heldFinger)){try{heldButton.releasePointerCapture(heldFinger);}catch{}}
  if(dragFinger!==undefined&&cv.hasPointerCapture?.(dragFinger)){try{cv.releasePointerCapture(dragFinger);}catch{}}
 }
 // While the vehicle draws through the same renderer, keep this room and pose
 // for the return but do not paint or expose a second set of controls.
 function setVehicleCover(covered){
  stopMotion();wrap.inert=covered;wrap.style.visibility=covered?'hidden':'';
 }
 // Touch release can settle focus after the pointer handler returns. Restore
 // focus on the walk controls once that event cycle has completed.
 function focusReturn(){requestAnimationFrame(()=>{
  if(wrap.hidden||wrap.inert||wrap.contains(document.activeElement))return;
  toggle.focus({preventScroll:true});
 });}
 const stops=map.querySelector('.sector-map-stops');
 function stopViewport(){
  const top=stops.getBoundingClientRect().top+stops.clientTop;
  return {top,bottom:top+stops.clientHeight};
 }
 function revealFocused(stop){
  const view=stopViewport(),r=stop.getBoundingClientRect();
  if(r.top<view.top)stops.scrollTop+=Math.floor(r.top-view.top);
  else if(r.bottom>view.bottom)stops.scrollTop+=Math.ceil(r.bottom-view.bottom);
 }
 function focusVisibleStop(){
  const rows=[...stops.querySelectorAll('button[data-town-route]')],view=stopViewport();
  const here=rows.findIndex(b=>b.matches('[aria-current=location]'));
  const enabled=rows.filter(b=>!b.disabled);
  const firstVisible=enabled.filter(b=>{
   const r=b.getBoundingClientRect();return r.top>=view.top-.5&&r.bottom<=view.bottom+.5;
  }).sort((a,b)=>Math.abs(rows.indexOf(a)-here)-Math.abs(rows.indexOf(b)-here))[0];
  const next=firstVisible??enabled[0];
  if(next){next.focus({preventScroll:true});revealFocused(next);}
 }
 // Closing with the keyboard leaves focus on a stop that just went hidden; hand it
 // back to the toggle so the next Tab starts from the same place, not the body.
 function closeMap(){const held=map.contains(document.activeElement);stopMotion();menuOrigin=null;delete wrap.dataset.transitOrigin;delete wrap.dataset.transitOpen;map.hidden=true;toggle.setAttribute('aria-expanded','false');if(held)toggle.focus({preventScroll:true});}
 // Keep the current stop and its group heading inside the stop list after the panel
 // is shown or the layout flips (portrait lists scroll, landscape fits more rows).
 function revealCurrent(){
  const cur=map.querySelector('[aria-current=location]');
  cur?.scrollIntoView({block:'nearest'});
  cur?.closest('.sector-map-group')?.querySelector('span')?.scrollIntoView({block:'nearest'});
 }
 function openMap(origin=id,focusList=false){if(wrap.hidden)return false;stopMotion();menuOrigin=origin;wrap.dataset.transitOpen='true';if(origin!==id)wrap.dataset.transitOrigin=origin;renderMenu(origin);map.hidden=false;toggle.setAttribute('aria-expanded','true');
  // The list keeps its old scroll position, so reveal the current stop (with its group heading)
  // once the panel is visible.
  revealCurrent();
  // Keep the current-location cue and the keyboard focus in view together.
  if(focusList)focusVisibleStop();
  return true;}
 on(window,'resize',()=>{
  const next=matchMedia('(orientation: landscape)').matches;if(next===landscape)return;landscape=next;
  if(map.hidden)return;
  const focus=document.activeElement;
  if(stops.contains(focus)&&focus.matches('button[data-town-route]:not(:disabled)'))revealFocused(focus);
  else revealCurrent();
 });
 function hint(s){msg.textContent=s;last=t+4;}
// The ambient line is the only subtitle node and reuses itself in the two
// off-centre local CSS slots. Measure each slot against the visible walk
// buttons, doorway prompt, map, header, guild board and hint; keep the first
// clear slot. With no clear slot the line is hidden, never centred or overlapped.
let lineLayoutKey='';
function ambientRect(el){const base=wrap.getBoundingClientRect(),r=el.getBoundingClientRect();return {left:r.left-base.left,top:r.top-base.top,right:r.right-base.left,bottom:r.bottom-base.top};}
function ambientBlockers(){
 const els=[wrap.querySelector('.sector-walk'),toggle,door,map,wrap.querySelector('header'),guildBtn];
 if(msg.textContent&&msg.style.opacity!=='0')els.push(msg);
 return els.filter(el=>el&&!el.hidden&&el.getClientRects().length).map(el=>ambientRect(el)).filter(r=>r.right>r.left&&r.bottom>r.top);
}
function placeAmbient(){
 if(!ambient.textContent)return;
 const viewport={width:wrap.clientWidth,height:wrap.clientHeight};
 const candidates=TOWN_LINE_SLOTS.map(slot=>{ambient.dataset.slot=slot;return {slot,rect:ambientRect(ambient)};});
 const chosen=pickTownLineSlot(candidates,ambientBlockers(),viewport);
 ambient.dataset.slot=chosen?chosen.slot:'hidden';
}
 function enter(key='garage',remember=true){if(!ROOMS[key]||ROOMS[key].external)return false;dropped=false;wrap.hidden=false;
  if(!ren&&!externalDraw){try{ren=new T.WebGLRenderer({canvas:cv,alpha:false,antialias:true,powerPreference:'low-power'});ren.setPixelRatio(Math.min(1.65,devicePixelRatio||1));ren.outputColorSpace=T.SRGBColorSpace;}catch(e){wrap.hidden=true;throw e;}}
  change(key,false,remember);if(!externalDraw&&!handle){old=0;handle=requestAnimationFrame(loop);}return true;}
 function change(next,throughDoor=false,remember=true){const from=id;model?.reset();room?.dispose();id=next;if(releasedRoom(id))warmRen();ambient.textContent='';lineLayoutKey='';room=makeTownRoom(id,{rescued:progress()?.rescued??0,living:releasedRoom(id)});const [x,y,z,yaw,pitch]=room.start;pose=(throughDoor&&room.arrival(from))||{x,y,z,yaw,pitch};nextDoor=null;door.hidden=true;
  wrap.dataset.sector=id;wrap.querySelector('header small').textContent='ロカ ／ '+ROOMS[id].sub;wrap.querySelector('header strong').textContent=ROOMS[id].name;
  closeMap();
  // The annex names its own stage. Remember that so a fast-travel arrival cannot
  // replace the one line that tells a new player empty space from taken beds.
  stageHint=id==='annex';
  if(remember)onLocation(id);
  if(stageHint)hint(['まだ灯りのない、受け入れのための区画。','最初の寝床に灯りがともった。','暮らしの灯りが坑道の奥へ続く。'][annexStage(progress()?.rescued??0)]);
  else if(!walkHintSeen){walkHintSeen=true;hint('ドラッグで見回し ／ 長押しで歩く');}
  else hint('');
 }
 function renderMenu(current){
  const stops=townLandings(current);
  const menu=map.querySelector('.sector-map-stops');menu.replaceChildren();
  const here=stops.find(stop=>stop.current);
  const now=map.querySelector('.sector-map-now');if(now)now.textContent=ROOMS[current]?ROOMS[current].name:'';
  // Name the district (group) the traveller is standing in, next to the current stop.
  const district=map.querySelector('.sector-map-district');if(district)district.textContent=here?here.group:'';
  let group;
  for(const stop of stops){
   if(group?.dataset.group!==stop.group){
    group=document.createElement('div');group.className='sector-map-group';group.dataset.group=stop.group;
    const title=document.createElement('span');title.textContent=stop.group;group.append(title);menu.append(group);
   }
   const b=document.createElement('button');b.dataset.townRoute=stop.id;b.type='button';
   const label=document.createElement('span');label.className='sector-stop-label';label.textContent=stop.label;b.append(label);
   const out=!!ROOMS[stop.id]?.external;
   // The district leads the accessible name so screen readers hear "水源・設備 基幹区画"
   // rather than an isolated stop, and the current stop keeps its 現在地 tag.
   if(stop.current){b.disabled=true;b.setAttribute('aria-current','location');b.setAttribute('aria-label',stop.group+'・'+stop.label+'（現在地）');}
   else b.setAttribute('aria-label',stop.group+'・'+stop.label+(out?'へ移動。区画の外へ出る。':'へ移動'));
   group.append(b);
  }
 }
 function dismissMap(){const cb=menuOrigin==='garden'?onGarden:menuOrigin==='hall'?onHall:null;if(cb){close();cb();}else closeMap();}
 function go(dest,throughDoor=false,fast=false){const edge=fast?townTransit(menuOrigin??id,dest):passage(id,dest,progress());if(!edge.ok){closeMap();hint(edge.reason);return false;}
 if(edge.external){const cb=({garden:onGarden,hall:onHall,bench:onWorkshop})[dest];if(!cb){closeMap();hint(ROOMS[dest].name+'への接続口。');return false;}close();cb();return true;}
 change(dest,throughDoor);return true;}
 // Returning from the vehicle floor lands on the same doorway, not at the room mouth.
 function enterAtGate(key){
  if(!ROOMS[key]||ROOMS[key].external)return false;
  if(wrap.hidden||id!==key)enter(key,false);
  const spot=room?.gateArrival?.();
  if(!spot)return true;
  pose={...spot};stopMotion();nextDoor=null;door.hidden=true;
  return true;
 }
 function draw(renderer,aspect,dt){if(wrap.hidden||!room)return;dt=Math.max(0,Math.min(.07,dt||0));t+=dt;if(t>last)msg.textContent='';
   // The scene still renders, but opening the map must leave the player where
   // they are. A finger or key held across closing needs a fresh press.
   const ox=pose.x,oz=pose.z,oy=pose.yaw;
   if(map.hidden){
    const a=axis+Number(keys.has('s')||keys.has('ArrowDown'))-Number(keys.has('w')||keys.has('ArrowUp'));
    const s=Number(keys.has('d'))-Number(keys.has('a'));pose.yaw+=(Number(keys.has('ArrowLeft'))-Number(keys.has('ArrowRight')))*dt*1.4;
    const speed=model&&releasedRoom(id)?REN_WALK_SPEED:3.85, norm=Math.max(1,Math.hypot(a,s));
    const x=pose.x+(a*Math.sin(pose.yaw)+s*Math.cos(pose.yaw))*dt*speed/norm,z=pose.z+(a*Math.cos(pose.yaw)-s*Math.sin(pose.yaw))*dt*speed/norm;
    const allowed=room.street?room.street.step(x,z,ox,oz):[x,z];
    [pose.x,pose.z,pose.y]=room.clamp(...allowed);
   }
   const nearby=room.nearest(pose);if(nearby!==nextDoor){nextDoor=nearby;
   if(nearby)door.textContent=nearby.startsWith('vehicle:')?'車両路 › 乗り込む':'通路 › '+ROOMS[nearby].name;}
   door.hidden=!nearby||!map.hidden;guildBtn.hidden=id!=='guild'||!onGuild||!map.hidden;msg.style.opacity=nearby&&map.hidden&&msg.textContent.startsWith('ドラッグ')?'0':'1';
   if(model&&releasedRoom(id)){
    if(model.object.parent!==room.scene)room.scene.add(model.object);
    model.update(dt,pose,room.walkFloor(pose),pose.x-ox,pose.z-oz,oy!==pose.yaw);
   }
   const line=room.street?.update(dt,pose,map.hidden&&!nearby)||'';
   if(ambient.textContent!==line)ambient.textContent=line;
   const layoutKey=line?[line,wrap.clientWidth,wrap.clientHeight,map.hidden?1:0,nextDoor||'',guildBtn.hidden?1:0,msg.textContent,msg.style.opacity].join('|'):'';
   if(layoutKey!==lineLayoutKey){lineLayoutKey=layoutKey;if(layoutKey)placeAmbient();}
   room.errand?.update(dt);
   room.draw(renderer,aspect,pose,t,Boolean(model&&releasedRoom(id)));}
 function loop(now){if(wrap.hidden||dropped){handle=0;return;}let nw=cv.clientWidth,nh=cv.clientHeight;if(nw!==w||nh!==h){w=nw;h=nh;ren.setSize(w,h,false);}draw(ren,w/Math.max(1,h),old?(now-old)/1000:0);old=now;handle=requestAnimationFrame(loop);}
 function close(){wrap.hidden=true;closeMap();if(handle){cancelAnimationFrame(handle);handle=0;}room?.dispose();room=null;}
 // The field suppresses a synthetic click immediately after a touch drag.
 // Route controls still accept a genuine stationary pointer release.
 const routeButton=e=>e.target.closest?.('.sector-map-toggle,.sector-door,.sector-guild,[data-town-route]');
 function act(b,viaKey=false){if(b===toggle){if(map.hidden)openMap(undefined,viaKey);else dismissMap();}
   else if(b===door){if(nextDoor?.startsWith('vehicle:')){
     // The doorway is the same landmark the drive scene builds on the right wall.
     const landing=nextDoor.slice(8);
     if(onDrive){closeMap();onDrive(landing);}else hint('車両路はまだこの区画に通じていない。');
   }else if(nextDoor)go(nextDoor,true);}else if(b===guildBtn){if(onGuild)onGuild();}else if(b.dataset.townRoute)go(b.dataset.townRoute,false,true);}
 let consumedTouch=null;
 const routeTaps=new Map();
 // When travel reveals another overlay, a compatibility click at the same
 // position must not press an underlying town/field control.
 on(window,'pointerdown',e=>{consumedTouch=null;routeTaps.delete(e.pointerId);},true);
 on(window,'click',e=>{const c=consumedTouch;if(!c||!e.detail||performance.now()-c.time>600||Math.hypot(e.clientX-c.x,e.clientY-c.y)>12)return;
  consumedTouch=null;e.preventDefault();e.stopImmediatePropagation();},true);
 on(wrap,'pointerdown',e=>{const b=routeButton(e);if(b&&e.pointerType==='touch')routeTaps.set(e.pointerId,{b,x:e.clientX,y:e.clientY});});
 on(wrap,'pointerup',e=>{const b=routeButton(e),p=routeTaps.get(e.pointerId);routeTaps.delete(e.pointerId);if(!b||!p||p.b!==b||Math.hypot(e.clientX-p.x,e.clientY-p.y)>12)return;
   consumedTouch={time:performance.now(),x:e.clientX,y:e.clientY};e.preventDefault();act(b);});
 on(wrap,'pointercancel',e=>{routeTaps.delete(e.pointerId);});on(wrap,'click',e=>{const b=routeButton(e);if(b)act(b,e.detail===0);});
 for(const b of wrap.querySelectorAll('[data-sector-step]')){
   on(b,'pointerdown',e=>{if(wrap.hidden||!map.hidden||walkFinger!==null)return;e.preventDefault();walkFinger=e.pointerId;walkButton=b;axis=Number(b.dataset.sectorStep);b.setPointerCapture(e.pointerId);});
   for(const ev of ['pointerup','pointercancel','lostpointercapture'])on(b,ev,e=>{if(e.pointerId===walkFinger){walkFinger=null;walkButton=null;axis=0;}});
 }
 on(cv,'pointerdown',e=>{if(wrap.hidden||!map.hidden||drag)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY};cv.setPointerCapture(e.pointerId);});
 on(cv,'pointermove',e=>{if(!map.hidden||drag?.id!==e.pointerId||!pose)return;pose.yaw-=(e.clientX-drag.x)*.005;pose.pitch=Math.max(-.78,Math.min(.64,pose.pitch-(e.clientY-drag.y)*.005));drag.x=e.clientX;drag.y=e.clientY;});
 for(const event of ['pointerup','pointercancel','lostpointercapture'])on(cv,event,e=>{if(e.pointerId===drag?.id)drag=null;});
 const movement=new Set(['w','a','s','d','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
 on(window,'keydown',e=>{if(wrap.hidden||wrap.inert)return;if(movement.has(e.key)){e.preventDefault();e.stopPropagation();if(map.hidden&&!e.repeat)keys.add(e.key);}if(e.key==='Escape'){if(!map.hidden){dismissMap();e.stopPropagation();}else if(onGarden){close();onGarden();e.stopPropagation();}}},true);
 on(window,'keyup',e=>keys.delete(e.key));on(window,'blur',stopMotion);
 return {enter,go,openMap,enterAtGate,draw,close,setVehicleCover,focusReturn,showHint:hint,dispose(){close();dropped=true;ren?.dispose();listeners.forEach(f=>f());style.remove();wrap.remove();},cancelMotion:stopMotion,get active(){return !wrap.hidden;},get snapshot(){return {id,pose:pose&&{...pose},door:nextDoor,calls:ren?.info.render.calls,triangles:ren?.info.render.triangles};}};
}
