import {RUBBLE_ROAD_ARRIVAL_SWITCH, RUBBLE_ROAD_ARRIVAL_VALUE} from '../docs/regions-20261226/rubble/private-rubble-r180/rubble-road-arrival.js';
// Optional districts reached from the same in-game map. One live scene at a time.
// This module owns selection, the loading curtain and the return notice only.
// It never writes equipment/bag saves and never invents field navigation or a
// jump destination for a district: those scenes have no coordinates on the map.
import {fieldPlaceName} from '../03_field/controls.js';
import {createMinatoParentBridge,isSameOrigin} from './minato-frame-bridge.js';
import {installDistrictArt} from './district-art.js';

export const LOADING_LABEL='読み込み中';
export const ENTER_LABEL='現地を見る';
export const RETURN_FALLBACK='元の位置へ戻った';
export const ARRIVAL_BEAT_MS=700;
export const READY_POLL_MS=120;
export const READY_TIMEOUT_MS=15000;

// Minato first load reuses the existing district loading state. Nothing is
// shown while the real painted frame arrives within the grace time; a long
// wait gets one quiet note, and a real failure is worded separately.
export const MINATO_GRACE_MS=350;
export const MINATO_SLOW_MS=2600;
export const MINATO_SLOW_LABEL='準備に時間がかかっています';
export const MINATO_FAILED_LABEL='開けませんでした';

export const DISTRICTS=Object.freeze({
 minato:Object.freeze({id:'minato',name:'ミナト',src:'docs/minato-workshop-loop/index-r180.html',art:'03_field/assets/tide.svg'}),
 salt:Object.freeze({id:'salt',name:'流星の塩湖',src:'docs/salt-lake-loop/docs/salt-meteor-lookout.html',art:'03_field/assets/painted-night-sky.webp'}),
 workshop:Object.freeze({id:'workshop',name:'工房',src:'docs/minato-workshop-loop/workshop-b-trial.html',art:'02_workshop/crew-cart-shell.webp'}),
 garage:Object.freeze({id:'garage',name:'車庫',src:'docs/garage-loadout-preview.html',art:'02_workshop/crew-cart-patch.webp'}),
 leaves:Object.freeze({id:'leaves',name:'赤と黄金の葉の海',src:'leaves/docs/leaf-ocean-entry.html',art:'leaves/docs/leaf-ocean-material/ginkgo-bed.webp'}),
 rubble:Object.freeze({id:'rubble',name:'瓦礫の海',src:'rubble/private-rubble-r180/',art:'rubble/private-rubble-r180/rubble-sea-bed.webp'}),
});

// Tapping a tile only selects a candidate. Unknown ids never select anything.
export function districtSelection(id){
 return typeof id==='string'&&Object.hasOwn(DISTRICTS,id)?id:null;
}

export function districtDetail(selectedId){
 const id=districtSelection(selectedId),entry=id?DISTRICTS[id]:null;
 return {
  id,
  name:entry?entry.name:'遠征先を選ぶ',
  note:entry
   ?'「'+ENTER_LABEL+'」で向かいます。'
   :'行きたい場所の絵を選んでください。',
  enterLabel:ENTER_LABEL,
  enterDisabled:!entry,
 };
}

// The black curtain has two distinct beats: name + 読み込み中 while the scene
// is actually being prepared, then only the name for one beat after a frame.
export function loadingCurtain(name){return {name,status:LOADING_LABEL};}
export function arrivalCurtain(name){return {name,status:''};}

// The notice is derived from the real field coordinates (fieldPlaceName).
// With no name we do not guess a place.
export function returnNotice(placeName){
 const name=typeof placeName==='string'?placeName.trim():'';
 return name?name+'へ戻った':RETURN_FALLBACK;
}

// Read-only probe of the embedded Minato document. Only a completed first
// draw is 'painted'; a real boot error is 'failed', never mistaken for delay.
export function minatoSceneState(doc){
 if(!doc)return 'failed';
 if(doc.readyState!=='complete')return 'loading';
 try{
  const canvas=doc.querySelector?.('#scene3d');
  if(!canvas)return 'failed';
  const mark=canvas.dataset?.minatoLoad??canvas.getAttribute?.('data-minato-load');
  return mark==='failed'?'failed':mark==='painted'?'painted':'loading';
 }catch{return 'loading';}
}

// Parent-side readiness for each embedded scene. Same-origin documents only;
// a probe that cannot be read stays false and the timeout reveals honestly.
export function districtScenePrepared(id,doc){
 if(!doc||doc.readyState!=='complete')return false;
 const q=selector=>doc.querySelector(selector);
 switch(id){
  case 'minato': return !!q('#scene3d')&&minatoSceneState(doc)!=='failed';
  case 'salt': {
   const note=q('#salt-meteor-note');
   return !!q('#salt-meteor-view')&&(!note||note.hidden===true);
  }
  case 'workshop': {
   const stage=q('#wsBStage');
   return stage?.dataset?.ready==='true';
  }
  case 'garage': {
   const bays=q('#bays');
   return !!bays&&bays.children.length>0;
  }
  case 'leaves': {
   const inner=q('#leaf-ocean-stage iframe');
   if(!inner)return false;
   try{
    const d=inner.contentDocument;
    return !!d&&d.readyState==='complete'&&!!d.querySelector('canvas');
   }catch{return false;}
  }
  case 'rubble': {
   const cover=q('#field-loading');
   return !!q('#field-view')&&!!cover&&cover.hidden===true;
  }
  default: return true;
 }
}

// DOM-free transition session so Node can exercise the real loading/beat/timeout
// order without a browser. Callbacks own presentation; this owns only phases.
export function createDistrictSession(options={}){
 const {prepared=()=>true,painted=(entry,done)=>done(),
  schedule=globalThis.setTimeout,cancel=globalThis.clearTimeout,
  interval=globalThis.setInterval,clearInterval:stopInterval=globalThis.clearInterval,
  beatMs=ARRIVAL_BEAT_MS,pollMs=READY_POLL_MS,timeoutMs=READY_TIMEOUT_MS,
  onCurtain=()=>{},onTimeout=()=>{},onFail=()=>{}}=options;
 let token=0,phase='idle',entry=null,timeoutId=null,pollId=null,beatId=null;
 function clearTimers(){
  if(timeoutId!==null){cancel(timeoutId);timeoutId=null;}
  if(pollId!==null){stopInterval(pollId);pollId=null;}
  if(beatId!==null){cancel(beatId);beatId=null;}
 }
 function begin(next){
  if(!next)return null;
  clearTimers();
  const mine=++token;
  entry=next;phase='loading';onCurtain(next,'loading');
  timeoutId=schedule(()=>{
   timeoutId=null;
   if(mine!==token||phase!=='loading')return;
   if(pollId!==null){stopInterval(pollId);pollId=null;}
   phase='timeout';onCurtain(next,'timeout');onTimeout(next);
  },timeoutMs);
  return mine;
 }
 function loaded(){
  if(phase!=='loading'||pollId!==null)return;
  const mine=token,target=entry;
  pollId=interval(()=>{
   if(mine!==token||phase!=='loading')return;
   if(!prepared(target))return;
   if(pollId!==null){stopInterval(pollId);pollId=null;}
   painted(target,()=>{
    if(mine!==token||phase!=='loading')return;
    phase='arrived';onCurtain(target,'arrived');
    beatId=schedule(()=>{
     beatId=null;
     if(mine!==token||phase!=='arrived')return;
     phase='open';onCurtain(target,'open');
    },beatMs);
   });
  },pollMs);
 }
 function fail(reason='error'){
  if(phase!=='loading')return false;
  const target=entry;
  clearTimers();
  phase='failed';onCurtain(target,'failed');onFail(target,reason);
  return true;
 }
 function end(){
  ++token;clearTimers();phase='idle';entry=null;
 }
 return {begin,loaded,fail,end,get phase(){return phase},get entry(){return entry}};
}

export function installDistricts(host,options={}){
 const nav=document.querySelector('#district-map');
 if(!nav)return;
 const root=new URL('../docs/regions-20261226/',import.meta.url);
 const dialog=document.querySelector('#district-view'),slot=dialog.querySelector('.district-scene'),heading=document.querySelector('#district-title');
 const close=document.querySelector('#district-close');
 const detailName=document.querySelector('#district-detail-name');
 const detailNote=document.querySelector('#district-detail-note');
 const enterButton=document.querySelector('#district-enter');
 const statusLine=document.querySelector('#district-status');
 let selected=null,frame=null,curtain=null,minatoBridge=null,opener=null,opened=false;
 let noticeTimers=[];
 const reduceMotion=options.reduceMotion??globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches??false;
 const timerSchedule=options.schedule??globalThis.setTimeout,timerCancel=options.cancel??globalThis.clearTimeout;

 function clearNoticeTimers(){
  for(const id of noticeTimers){try{timerCancel(id);}catch{}}
  noticeTimers=[];
 }
 function currentMinatoState(){
  const childDoc=frame?.contentDocument;
  if(!childDoc)return 'loading';
  try{return minatoSceneState(childDoc);}catch{return 'loading';}
 }
 // Minato only: reuse the existing curtain element as a quiet, delayed note.
 function startMinatoNotice(target){
  clearNoticeTimers();
  if(!target)return;
  const status=target.querySelector('.district-curtain-status');
  target.hidden=true;target.dataset.phase='quiet';
  if(status)status.textContent=LOADING_LABEL;
  const graceMs=Number.isFinite(options.veilGraceMs)?Math.max(0,options.veilGraceMs):MINATO_GRACE_MS;
  const slowMs=Number.isFinite(options.veilSlowMs)?Math.max(graceMs,options.veilSlowMs):MINATO_SLOW_MS;
  const still=()=>curtain===target&&session.phase==='loading';
  noticeTimers.push(timerSchedule(()=>{
   if(!still())return;
   const state=currentMinatoState();
   if(state==='painted'||state==='failed')return;
   target.hidden=false;target.dataset.phase='loading';
   if(status)status.textContent=LOADING_LABEL;
   if(slowMs>graceMs)noticeTimers.push(timerSchedule(()=>{
    if(!still())return;
    const slowState=currentMinatoState();
    if(slowState==='painted'||slowState==='failed')return;
    target.dataset.phase='slow';
    if(status)status.textContent=MINATO_SLOW_LABEL;
   },slowMs-graceMs));
  },graceMs));
 }
 function showMinatoFailure(target){
  clearNoticeTimers();
  if(!target)return;
  target.hidden=false;target.dataset.phase='failed';
  const status=target.querySelector('.district-curtain-status');
  if(status)status.textContent=MINATO_FAILED_LABEL;
 }
 function failMinato(reason='scene'){
  if(!opened)return false;
  const target=curtain;
  const accepted=session.fail(reason);
  if(!accepted&&target){showMinatoFailure(target);return true;}
  return accepted;
 }

 const session=createDistrictSession({
  schedule:options.schedule,cancel:options.cancel,interval:options.interval,clearInterval:options.clearInterval,
  beatMs:options.beatMs??(reduceMotion?350:ARRIVAL_BEAT_MS),
  pollMs:options.pollMs??READY_POLL_MS,timeoutMs:options.timeoutMs??READY_TIMEOUT_MS,
  prepared:()=>{
   try{
    if(!frame)return false;
    const doc=frame.contentDocument,id=session.entry?.id;
    if(id==='minato'){
     const state=minatoSceneState(doc);
     if(state==='failed'){failMinato('scene');return false;}
     return !!doc&&doc.readyState==='complete'&&!!doc.querySelector('#scene3d');
    }
    return districtScenePrepared(id,doc);
   }catch{return false;}
  },
  painted:(target,done)=>{
   let win=null;
   try{
    win=frame?.contentWindow||null;
    if(target.id!=='minato'){
     const inner=win?.document?.querySelector('#leaf-ocean-stage iframe');
     if(inner?.contentWindow)win=inner.contentWindow;
    }
   }catch{}
   if(target.id==='minato'){
    // Wait for the child's real first draw, not just its static canvas. A
    // failed child never claims arrival; no child frame clock waits honestly.
    const childFrame=frame;
    let left=2,watching=true;
    const stateNow=()=>{try{return minatoSceneState(childFrame?.contentDocument);}catch{return 'loading';}};
    const stop=()=>{watching=false;};
    const finish=()=>{if(!watching)return;watching=false;done();};
    const tick=()=>{
     if(!watching)return;
     if(frame!==childFrame){stop();return;}
     const state=stateNow();
     if(state==='failed'){stop();failMinato('scene');return;}
     if(state==='painted'){if(--left<=0){finish();return;}}
     else left=2;
     try{win.requestAnimationFrame(tick);}catch{stop();}
    };
    try{
     if(win&&typeof win.requestAnimationFrame==='function')win.requestAnimationFrame(tick);
     else if(stateNow()==='painted')done();
    }catch{}
    return;
   }
   let left=2;
   const tick=()=>{
    if(--left<=0){done();return;}
    try{win.requestAnimationFrame(tick);}catch{done();}
   };
   try{
    if(win&&typeof win.requestAnimationFrame==='function')win.requestAnimationFrame(tick);
    else done();
   }catch{done();}
  },
  onCurtain:(entry,phase)=>{
   if(!curtain)return;
   if(entry.id==='minato'){
    if(phase==='loading'){startMinatoNotice(curtain);return;}
    clearNoticeTimers();
    if(phase==='arrived'||phase==='open'||phase==='timeout'){curtain.remove();curtain=null;return;}
    if(phase==='failed'){showMinatoFailure(curtain);return;}
    return;
   }
   curtain.dataset.phase=phase;
   if(phase==='arrived'){
    const status=curtain.querySelector('.district-curtain-status');
    if(status)status.remove();
   }else if(phase==='open'||phase==='timeout'){
    curtain.remove();curtain=null;
   }
  },
  onFail:(entry,reason)=>{
   if(entry.id==='minato'&&curtain)curtain.dataset.reason=reason;
  },
  onTimeout:entry=>{
   // Minato already showed the quiet delay note. No toast may remain for it.
   if(entry.id==='minato')return;
   host.toast(entry.name+'の描画を確認できませんでした。表示は続けます。',4500);
  },
});

 function syncSelection(){
  const detail=districtDetail(selected);
  if(detailName)detailName.textContent=detail.name;
  if(detailNote)detailNote.textContent=detail.note;
  if(enterButton){enterButton.textContent=detail.enterLabel;enterButton.disabled=detail.enterDisabled;}
  for(const b of nav.querySelectorAll('button[data-district]'))
   b.setAttribute('aria-pressed',String(b.dataset.district===detail.id));
 }

 function clearScene(){
  dialog.classList.remove('scenic-frame-clean','scenic-drive-host');
  session.end();
  clearNoticeTimers();
  minatoBridge?.close();minatoBridge=null;
  if(frame){frame.remove();frame=null;}
  if(curtain){curtain.remove();curtain=null;}
 }

 function finish(){
  if(!opened)return;
  opened=false;
  clearScene();
  host.setPaused(false);
  const target=opener;opener=null;
  target?.focus?.({preventScroll:true});
  const notice=returnNotice(fieldPlaceName(host.state));
  if(statusLine)statusLine.textContent=notice;
  host.toast(notice);
 }

 dialog.addEventListener('close',finish);
 close.addEventListener('click',()=>dialog.close());
 // ミナト子画面の1台にだけ、その contentWindow へ渡した専用 port を開く。
 // 親 window の message は購読しない。閉じた時は port ごと閉じる。
 function attachMinato(target){
  if(!target||target!==frame||!target.isConnected||!dialog.open)return;
  const win=target.contentWindow, origin=globalThis.location?.origin;
  if(!win||!origin||!isSameOrigin(target.src||'',origin))return;
  minatoBridge?.close();minatoBridge=null;
  minatoBridge=createMinatoParentBridge({
   targetWindow:win,origin,
   isActive:()=>target===frame&&target.isConnected&&dialog.open,
   onEvidence:evidence=>{
    const entry=host.adventure?.minato;
    if(!entry||typeof entry.offer!=='function')return {ok:false};
    return entry.offer(evidence);
   },
  });
 }
 function go(id,from){
  const key=districtSelection(id),data=key?DISTRICTS[key]:null;
  if(!data||dialog.open)return;
  const src=new URL(data.src,root),pageOrigin=globalThis.location?.origin;
  if(pageOrigin&&src.origin!==pageOrigin)return;
   if(key==='minato'){src.searchParams.set('groundDefault','b');src.searchParams.set('v','20270101.06');}
  // The explicit map entrance starts at the same wreck-sea lane as the road portal.
  // Merely selecting the district never opens a frame or moves the parent vehicle.
  if(key==='rubble')src.searchParams.set(RUBBLE_ROAD_ARRIVAL_SWITCH,RUBBLE_ROAD_ARRIVAL_VALUE);
  if(key==='salt'||key==='leaves')src.searchParams.set('v','20270101.07');
  if(key==='salt'){
   const armor=host.state?.driveProfile?.armor;
   if(armor==='patch'||armor==='shell'){
    src.searchParams.set('salt-drive','1');
    src.searchParams.set('armor',armor);
   }
  }
  if(key==='leaves'){
   src.searchParams.set('gold-route','1');
   src.searchParams.set('maple-route','1');
   const armor=host.state?.driveProfile?.armor;
   if(armor==='patch'||armor==='shell')src.searchParams.set('leaf-armor',armor);
  }
  opener=from||enterButton;opened=true;
  if(statusLine)statusLine.textContent='';
  heading.textContent=data.name;
  clearScene();
  const minato=key==='minato';
  const nextCurtain=document.createElement('div');
  nextCurtain.className=minato?'district-curtain district-veil':'district-curtain';
  nextCurtain.dataset.phase=minato?'quiet':'loading';
  if(minato)nextCurtain.hidden=true;
  nextCurtain.setAttribute('role','status');nextCurtain.setAttribute('aria-live','polite');
  const name=document.createElement('strong');name.className='district-curtain-name';name.textContent=data.name;
  const status=document.createElement('b');status.className='district-curtain-status';status.textContent=LOADING_LABEL;
  nextCurtain.append(name,status);
  const nextFrame=document.createElement('iframe');nextFrame.title=data.name;nextFrame.allow='fullscreen';
  nextFrame.addEventListener('error',()=>{
   if(frame!==nextFrame||!minato)return;
   failMinato('load');
  });
  nextFrame.addEventListener('load',()=>{
   if(frame!==nextFrame)return;
   let minatoState=null;
   try{
    const child=nextFrame.contentDocument;
    if(child){
     const back=child.querySelector('#backToGuide');
     if(back){back.textContent='地図へ戻る';back.addEventListener('click',e=>{e.preventDefault();dialog.close();});}
     child.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&(e.shiftKey||e.ctrlKey)){e.preventDefault();dialog.close();}
     });
     if(minato)minatoState=minatoSceneState(child);
    }else if(minato)minatoState='failed';
   }catch{if(minato)minatoState='failed';}
   if(minato&&minatoState==='failed'){failMinato('scene');return;}
   if(id==='minato')attachMinato(frame);
   if(key==='salt')nextFrame.contentWindow?.focus?.();
   session.loaded();
  });
  nextFrame.src=src;
  frame=nextFrame;curtain=nextCurtain;
  slot.replaceChildren(frame,curtain);
  host.setPaused(true);
  session.begin(data);
  dialog.showModal();close.focus({preventScroll:true});
 }

 for(const d of Object.values(DISTRICTS)){
  const b=document.createElement('button');b.type='button';b.className='district-pick';b.dataset.district=d.id;
  b.setAttribute('aria-pressed','false');b.setAttribute('aria-controls','district-detail');
  const img=document.createElement('img');img.alt='';img.loading='lazy';img.decoding='async';
  const label=document.createElement('span');label.textContent=d.name;
  b.append(img,label);
  b.addEventListener('click',()=>{selected=districtSelection(d.id);if(statusLine)statusLine.textContent='';syncSelection();});
  nav.append(b);
 }
 installDistrictArt({doc:document,base:root});
 syncSelection();

 enterButton?.addEventListener('click',()=>{if(selected)go(selected,enterButton);});
}
