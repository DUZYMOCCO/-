import {bindDriveTouch} from '../03_field/drive-touch.js';
import {seatDragAngles,seatView} from '../04_encounters/seat-aim.js';

// The regions use the same seat angle and eye-position rules as the main field.
export function scenicTurretPose(vehicle,yaw=0,pitch=0){
  const aim=seatView({...vehicle,crewView:'turret',seatYaw:yaw,seatPitch:pitch},true,()=>vehicle.y);
  const {origin}=aim, {yaw:a,pitch:b}=aim,c=Math.cos(b);
  return {origin,target:{x:origin.x+Math.sin(a)*c*20,y:origin.y+Math.sin(b)*20,z:origin.z-Math.cos(a)*c*20}};
}
const paths={
 seat:'<circle cx="12" cy="12" r="7"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/>',
 clean:'<path d="M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5"/><path d="M8 12h8"/>'
};
function toolbarButton(doc,type,text,tip=text){
  const b=doc.createElement('button');b.type='button';b.dataset.viewTool=type;
  b.setAttribute('aria-label',text);b.setAttribute('aria-pressed','false');b.title=tip;
  b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+paths[type]+'</svg>';return b;
}
function style(doc){
  if(doc.getElementById('scenic-view-style'))return;
  const link=doc.createElement('link');link.id='scenic-view-style';link.rel='stylesheet';
  link.href=new URL('./field-view.css?v=2',import.meta.url);doc.head.append(link);
}
// Each same-origin embedding level only affects its own visible chrome.
// No document is navigated, no storage and no route state are changed.
function parentChrome(win,show){
  for(let child=win;child.parent!==child;){
    try{
      const frame=child.frameElement,parent=child.parent;
      if(!frame)break;
      if(frame.closest('#leaf-ocean-stage'))parent.document.documentElement.classList.toggle('scenic-inner-clean',show);
      const surround=frame.closest('#district-view,#salt-b-dialog,#leaf-route-scenery');
      if(surround)surround.classList.toggle('scenic-frame-clean',show);
      child=parent;
    }catch{break;}
  }
}
export function installFieldView(canvas,{request=()=>{},onChange=()=>{},externalSeat=null}={}){
  const doc=canvas.ownerDocument,win=doc.defaultView;
  style(doc);
  let seated=false,clean=false,drag=null,yaw=0,pitch=0;
  const toolbar=doc.createElement('div'); toolbar.className='field-view-tools';
  if(externalSeat)toolbar.classList.add('field-view-main');
  const seat=externalSeat?null:toolbarButton(doc,'seat','砲塔視点','砲塔視点 (C)');
  const hide=toolbarButton(doc,'clean','表示を消す','表示を消す (H)。戻すには画面をタップ');
  if(seat)toolbar.append(seat);toolbar.append(hide);doc.body.append(toolbar);
  const events=new AbortController(),signal=events.signal;
  const on=(node,name,fn,capture=false)=>node.addEventListener(name,fn,{signal,capture});
  function applyClean(next){
    clean=!!next;
    doc.documentElement.classList.toggle('scenic-clean',clean);
    parentChrome(win,clean);
    hide.setAttribute('aria-pressed',String(clean));
    if(clean)doc.activeElement?.blur?.();
    else hide.focus({preventScroll:true});
    onChange();
  }
  function select(){
    seated=!seated;drag=null;yaw=0;pitch=0;
    seat.setAttribute('aria-pressed',String(seated));onChange();
  }
  function tick(){
    if(!externalSeat)return;
    const active=externalSeat();
    toolbar.hidden=!active;
    if(!active&&clean)applyClean(false);
  }
  function key(e){
    if(e.altKey||e.ctrlKey||e.metaKey||e.target?.matches?.('input,textarea,select,[contenteditable=true]'))return;
    const toggle=e.code==='KeyH'||(e.code==='Escape'&&clean);
    const seatKey=e.code==='KeyC'&&!externalSeat&&!clean;
    if(toggle&&(!externalSeat||externalSeat())||seatKey){
      e.preventDefault();e.stopImmediatePropagation();
      if(!e.repeat){if(toggle)applyClean(!clean);else select();}
    }else if(clean&&!['Tab','ShiftLeft','ShiftRight'].includes(e.code)){
      // This is a view, not a second control mode for movement or firing.
      e.preventDefault();e.stopImmediatePropagation();
    }
  }
  function down(e){
    if(!seated&&!clean||!e.isPrimary||e.button!==0)return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY,moved:false};
    try{canvas.setPointerCapture(e.pointerId);}catch{}
    if(!externalSeat){e.preventDefault();e.stopImmediatePropagation();}
  }
  function move(e){
    if(e.pointerId!==drag?.id)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(Math.hypot(e.clientX-drag.sx,e.clientY-drag.sy)>8)drag.moved=true;
    drag.x=e.clientX;drag.y=e.clientY;
    if(seated){
      ({yaw,pitch}=seatDragAngles(yaw,pitch,dx,dy,'turret'));request();
    }
    if(!externalSeat)e.stopImmediatePropagation();
  }
  function up(e){
    if(e.pointerId!==drag?.id)return;
    if(clean&&e.type==='pointerup'&&!drag.moved&&Math.hypot(e.clientX-drag.sx,e.clientY-drag.sy)<8){
      applyClean(false);
    }
    drag=null;
    if(!externalSeat)e.stopImmediatePropagation();
  }
  const toggle=()=>applyClean(!clean);
  if(seat)on(seat,'click',select);
  on(hide,'click',toggle);
  on(win,'keydown',key,true);
  on(canvas,'pointerdown',down,true);
  on(canvas,'pointermove',move,true);
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])on(canvas,ev,up,true);
  on(win,'blur',()=>{drag=null;});
  on(win,'pagehide',()=>{drag=null;if(clean)applyClean(false);});
  tick();
  return {
    tick,
    get blocked(){return seated||clean;},
    get seated(){return seated;}, get clean(){return clean;},get pitch(){return pitch;},
    apply(camera,vehicle){
      if(!seated)return;
      const view=scenicTurretPose(vehicle,yaw,pitch);
      camera.position.set(view.origin.x,view.origin.y,view.origin.z);
      camera.lookAt(view.target.x,view.target.y,view.target.z);
    },
    dispose(){if(clean)applyClean(false);events.abort();toolbar.remove();}
  };
}

// The scenic renderers still own their worlds. When entered from the game map,
// reuse the game's actual controls and return back through its existing dialog.
export function installDistrictDrive(canvas,{blocked,change}){
  const doc=canvas.ownerDocument,win=doc.defaultView;
  let field,dialog;
  try{
    for(let child=win;child.parent!==child;child=child.parent){
      dialog=child.frameElement?.closest('#district-view[open],#salt-b-dialog[open],#leaf-route-scenery:not([hidden])');
      if(dialog){field=dialog.ownerDocument;break;}
    }
  }catch{return null;}
  if(!dialog||!field)return null;
  const ids=['drive-pad','drive-pedals','field-instruments','field-map-toggle'];
  const sources=ids.map(id=>field.getElementById(id));
  if(sources.some(el=>!el))return null;
  const style=doc.createElement('link');style.rel='stylesheet';
  style.href=field.querySelector('link[href*="03_field/field.css"]')?.href
    ??new URL('../03_field/field.css',import.meta.url).href;
  doc.head.append(style);
  const hud=doc.createElement('div');hud.id='field-hud';
  hud.className='scenic-drive-hud';
  hud.append(...sources.map(el=>doc.importNode(el,true)));
  doc.body.append(hud);
  doc.documentElement.classList.add('district-drive-ui');
  hud.querySelector('#field-ground')?.remove();
  hud.querySelector('.first-drive-cue')?.remove();
  const map=hud.querySelector('#field-map-toggle');
  map.setAttribute('aria-label','地図');map.title='地図 (M)';
  const events=new AbortController(),signal=events.signal;
  const toMap=()=>{
    if(dialog.id==='district-view'){if(dialog.open)dialog.close();return;}
    const fieldMap=field.getElementById('field-map-toggle');
    if(dialog.id==='salt-b-dialog'&&dialog.open){
      dialog.addEventListener('close',()=>fieldMap?.click(),{once:true});
      dialog.close();
    }else if(dialog.id==='leaf-route-scenery'&&!dialog.hidden){
      dialog.querySelector('#leaf-route-scenery-close')?.click();
      if(dialog.hidden)fieldMap?.click();
    }
  };
  map.addEventListener('click',toMap,{signal});
  win.addEventListener('keydown',e=>{
    if(e.code!=='KeyM'||e.altKey||e.ctrlKey||e.metaKey)return;
    e.preventDefault();if(!e.repeat)toMap();
  },{signal});
  const touch=bindDriveTouch(doc,{blocked,change});
  dialog.classList.add('scenic-drive-host');
  const restoreFallback=()=>dialog.classList.remove('scenic-drive-host');
  win.addEventListener('pagehide',restoreFallback,{signal});
  const speed=hud.querySelector('#speed-number');
  return {input:touch.input,clear:touch.clear,
    speed(mps){const value=String(Math.round(Math.abs(mps)*3.6));if(speed.textContent!==value)speed.textContent=value;},
    dispose(){events.abort();restoreFallback();touch.dispose();style.remove();hud.remove();doc.documentElement.classList.remove('district-drive-ui');}};
}
