import {seatTap} from './seat-controls.js';
import {seatView} from '../04_encounters/seat-aim.js';
import {createShotArt} from './shot-art.js';
import * as hunt from '../04_encounters/encounters.js';
import {canRecoverPartner,recoverPartner,restoreStranded,saveStranded,evacuationLanding,FOOT_HP} from '../04_encounters/evacuation.js';
import {makeEvacuationArt} from '../05_art/evacuation-art.js';
import * as garage from '../02_workshop/workshop.js';
import {mountWorkshop} from '../02_workshop/workbench.js';
import {confirmedReturnSummary} from '../02_workshop/return-summary.js';
import {crewFor,crewModifiers} from '../02_workshop/crew.js';
import {addMainPractice,MAX_MAIN_PRACTICE} from '../02_workshop/main-practice.js';
import {DIG_GALLERY} from '../03_field/dig-gallery.js';
import {SALT_CACHE,SALT_CACHE_RECEIPT} from '../03_field/salt-cache.js';
import {readSaltCache,writeSaltCache,pendingSaltCache,excavationPaid,excavationBatchId} from './salt-cache-store.js';
import {mountDig,readDig,writeDig,pendingDig,excavationMaterialNote} from './excavation.js';
import {mountFieldBench} from './field-bench.js';
import {rememberRelicCargo,restoreRelicCargo,clearRegisteredRelicCargo} from './relic-cargo.js';
import * as fieldKit from './field-kit.js';
import * as roadCarry from './road-cargo-checkpoint.js';
import {RELAY as FIELD_SPOOL} from '../03_field/linebox.js';
import {SLUICE_CARGO,SLUICE_RECEIPT,looseSluiceScrap} from '../03_field/sluice-alcove.js';
import {DRY_RUIN,DRY_RUIN_RECEIPT,looseDryRuinCoil,takeDryRuinCoil} from '../03_field/dry-ruin.js';
import {createArtPack} from '../05_art/art-pack.js';
import {receipt,controlsFor} from './foundation.js';
import {ROUTES,readSurvey,stampSurvey,townSupplies} from '../03_field/survey.js';
import {hasRoadReturnCargo} from '../03_field/fast-travel.js';
import {createDebris} from './debris.js';

import {moveLimpet} from '../05_art/limpet.js';
import {moveSpringback} from '../05_art/small-roster.js';
import {createSalvage} from './scavenge.js';
import {firstDockNote,buildDockNote} from './ponco-note.js';
import {pickupRibbon} from './cargo-ribbon.js';
import {createSalvageSound} from './scavenge-sound.js';

const townCargoNames=Object.values(ROUTES).map(row=>row.good);
const conflictNote='別のタブで記録が更新されました。このタブの保存を止めました。古いタブを閉じるか、再読み込みしてください。';

export function installAdventure(host) {
  const {THREE,scene,state}=host;
  let storage=null;
  try {storage=globalThis.localStorage;} catch {}
  const sourceStorage=storage;
  const guard=storage?garage.guardWorkshopStorage(storage):null;
  storage=guard?.storage??null;
  state.survey=readSurvey(storage);
  let profileSave=storage?garage.readWorkshopSlots(storage):null;
  const protectedSave=!!profileSave?.protected;
  const fromBackup=profileSave?.source==='backup';
  profileSave=profileSave?.state??garage.createWorkshop();
  // No sidecar writes against a temporary profile, even if access later returns.
  if(protectedSave)storage=null;
  state.sluicePaid=excavationPaid(profileSave,SLUICE_RECEIPT);
  if(state.dryRuinPreview)state.dryRuinPaid=excavationPaid(profileSave,DRY_RUIN_RECEIPT);
  let excavation=readDig(storage),saltClaimed=readSaltCache(storage);
  function syncSaltCache(){
    state.saltCacheCollected=saltClaimed||excavationPaid(profileSave,SALT_CACHE_RECEIPT);
    if(pendingSaltCache(saltClaimed,profileSave))state.cargoGoods[SALT_CACHE.good]=1;
    else delete state.cargoGoods[SALT_CACHE.good];
  }
  syncSaltCache();
  function syncExcavation(){
    state.digGalleryOpen=excavation.open;state.digGalleryCollected=excavation.collected;
    state.digCargo=pendingDig(excavation,profileSave,kit.digSpent);
  }
  // The workshop garage always wins over an older pending load marker.
  if(profileSave.garage.includes('skiff')&&!state.excavated.includes('relay'))
    state.excavated.push('relay');
  let kit=fieldKit.readFieldKit(storage);
  syncExcavation();
  roadCarry.restoreRoadCargo(profileSave,kit,state);
  const resumedResin=roadCarry.resumeResinRun(profileSave,kit,state);
  let pendingMainPractice=0,evac=null;
  function rideWithCrew(){
    const ride=fieldKit.fieldRideProfile(profileSave,kit);
    let working=profileSave;
    if(evac&&evac.robot.status!=='seated'){
      working={...profileSave,crew:Object.fromEntries(profileSave.garage.map(chassis=>[
        chassis,Object.fromEntries(Object.entries(crewFor(profileSave,chassis)).map(([seat,id])=>[seat,id==='ponco'?null:id]))
      ]))};
    }
    return {...ride,playerMain:!crewFor(working,ride.chassis).main,
      crew:crewModifiers(working,ride.chassis),crewSecondary:crewModifiers(working,ride.chassis,'secondary')};
  }
  let current=rideWithCrew(), bench=null,wrote=false,scrapTaken=false,scrapCarried=0,ruinTaken=restoreRelicCargo(storage,state,profileSave);
  const runId=globalThis.crypto?.randomUUID?.()??String(Date.now())+'-'+Math.random().toString(36).slice(2);
  let player=()=>({x:state.x,z:state.z,heading:state.heading,speed:state.speed,
    aim:state.crewView!=='drive'&&!state.tier?seatView(state,state.crewView==='main',host.heightAt):null});
  const battle=hunt.createEncounters({loadout:current});
  evac=battle.evacuation;
  restoreStranded(evac,storage);
  current=rideWithCrew();hunt.setLoadout(battle,current);
  state.hasGear=current.armorId!=='bare';
  let latest=null,events=[],stepCount=0;
  state.driveProfile=current;
  const art=createArtPack(THREE,{onboardCompanion:true});
  if(host.carRoot&&art.car){host.carRoot.clear();host.carRoot.add(art.car);}
  if(host.giantRoot&&art.giant){host.giantRoot.clear();host.giantRoot.add(art.giant);}
  const evacArt=makeEvacuationArt(THREE,host,art);
  let feet=null,wideDetail=null;
  const fine=[];
  art.giant?.traverse(o=>{if(o.userData.scopeDetail===true)fine.push(o);});
  const skins=new Map();
  const shotArt=createShotArt(THREE,scene);
  const debris=createDebris(THREE,scene,host.heightAt);
  const salvageSound=createSalvageSound();
  const salvage=createSalvage(THREE,scene,host.heightAt,host.isBlocked,salvageSound.clank);
  const ringShape=new THREE.RingGeometry(.94,1,46);
  const ringMat=new THREE.MeshBasicMaterial({color:0xd7bf82,opacity:.7,transparent:true,side:THREE.DoubleSide,depthWrite:false});
    const ring=new THREE.Mesh(ringShape,ringMat);ring.rotation.x=-Math.PI/2;ring.visible=false;scene.add(ring);
  const groundRingGeometry=new THREE.BufferGeometry();
  const groundRingPoints=new Float32Array(72*3);
  groundRingGeometry.setAttribute('position',new THREE.BufferAttribute(groundRingPoints,3).setUsage(THREE.DynamicDrawUsage));
  const groundRingPaint=new THREE.LineBasicMaterial({color:0xb7aa79,opacity:.86,transparent:true,depthWrite:false});
  const groundRing=new THREE.LineLoop(groundRingGeometry,groundRingPaint);
  groundRing.frustumCulled=false;groundRing.visible=false;scene.add(groundRing);
  const cueMaterial=new THREE.MeshBasicMaterial({color:0xffc087,transparent:true,opacity:0,side:THREE.DoubleSide,depthWrite:false});
  const cue=new THREE.Mesh(ringShape,cueMaterial);cue.rotation.x=-Math.PI/2;cue.visible=false;scene.add(cue);
  let cueLife=0,cueSize=1,cueImpact=false;
  const arrivingShots=new Map(),linger=new Set();
  const focusMat=new THREE.MeshBasicMaterial({color:0xffd688,transparent:true,opacity:.91,depthWrite:false,side:THREE.DoubleSide});
  const focusMark=new THREE.Mesh(new THREE.RingGeometry(.90,1,24),focusMat);
  focusMark.name='crew-focus';focusMark.visible=false;scene.add(focusMark);
  const impactMark=new THREE.Mesh(new THREE.RingGeometry(.76,1,24),new THREE.MeshBasicMaterial({color:0xffbc73,transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide}));
  impactMark.name='shot-impact';impactMark.visible=false;scene.add(impactMark);
  const nav=document.createElement('aside');nav.className='adventure-tools';
  nav.setAttribute('aria-label','探索と回収');
  nav.innerHTML='<div class="adventure-status" aria-live="off"></div><div class="adventure-buttons"><button type="button" data-crew-view aria-label="視点切替：運転">運転</button><button type="button" data-power="main">主</button><button type="button" data-power="secondary">副</button><button type="button" data-power="special">特殊</button><button type="button" data-rescue hidden>工房へ救援</button></div>';
  const seatTools=document.createElement('div');seatTools.className='adventure-seat-tools';
  seatTools.innerHTML='<button type="button" data-seat-assist title="画面をドラッグして上下左右に照準">照準：補助</button>';
  nav.append(seatTools);document.body.append(nav);
  const reticle=document.createElement('div');reticle.className='seat-reticle';reticle.hidden=true;
  reticle.setAttribute('aria-hidden','true');document.body.append(reticle);
  const canvas=document.querySelector('#field-view'),assist=seatTools.querySelector('[data-seat-assist]');
  let drag=null;
  const seatedAim=()=>state.crewView!=='drive'&&!state.tier&&!state.disabled&&!host.paused;
  const limit=(x,a,b)=>Math.max(a,Math.min(b,x));
  const startAim=e=>{
    if(!seatedAim()||drag||e.button!==0)return;
    e.preventDefault();
    const base=seatView(state,state.crewView==='main',host.heightAt);
    const f=state.seatFocus;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,yaw:state.seatYaw??0,pitch:state.seatPitch??0,base,focus:f};
    canvas.setPointerCapture(e.pointerId);
  };
  const moveAim=e=>{
    if(e.pointerId!==drag?.id||!seatedAim())return;
    const x=e.clientX-drag.x,y=e.clientY-drag.y;
    if(!drag.moved&&Math.hypot(x,y)<6)return;
    if(!drag.moved&&drag.focus&&!state.seatManual){
      const {base,focus}=drag,dx=focus.x-base.origin.x,dz=focus.z-base.origin.z;
      const yaw=Math.atan2(dx,-dz)-state.heading;
      drag.yaw=Math.atan2(Math.sin(yaw),Math.cos(yaw));
      drag.pitch+=Math.atan2(focus.y-base.origin.y,Math.hypot(dx,dz))-base.pitch;
    }
    drag.moved=true;state.seatManual=true;
    state.seatYaw=limit(drag.yaw-x*.006,-1.14,1.14);
    state.seatPitch=limit(drag.pitch+y*.006,-.60,1.45);
  };
  const endAim=e=>{if(e.pointerId===drag?.id)drag=null;};
  canvas.addEventListener('pointerdown',startAim);canvas.addEventListener('pointermove',moveAim);
  for(const evt of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(evt,endAim);
  seatTap(assist,()=>{state.seatYaw=state.seatPitch=0;state.seatManual=false;drag=null;});
  const resetAimDrag=()=>{drag=null;};
  window.addEventListener('blur',resetAimDrag);
  window.addEventListener('orientationchange',resetAimDrag);
  const cameraButton=nav.querySelector('[data-crew-view]');
  const viewLabels={drive:'運転',main:'主砲',secondary:'副砲'};
  function showView(){
    const label=viewLabels[state.crewView]??viewLabels.drive;
    if(cameraButton.textContent!==label){cameraButton.textContent=label;cameraButton.setAttribute('aria-label','視点切替：'+label);}
    cameraButton.hidden=!!state.tier||(state.evacuationMode!=null&&state.evacuationMode!=='vehicle');
  }
  let aimTip=false;
  cameraButton.addEventListener('click',()=>{
    const view=host.cycleCrewView();showView();
    if(view!=='drive'&&!aimTip&&!host.paused){aimTip=true;host.toast('画面をなぞって照準。発射は「主」。',2600);}
  });
  const cameraTouches=new Map();
  cameraButton.addEventListener('pointerdown',e=>{
    if(e.pointerType==='touch'&&!e.isPrimary&&!host.paused)cameraTouches.set(e.pointerId,[e.clientX,e.clientY]);
  });
  for(const k of ['pointercancel','lostpointercapture'])cameraButton.addEventListener(k,e=>cameraTouches.delete(e.pointerId));
  cameraButton.addEventListener('pointerup',e=>{
    const from=cameraTouches.get(e.pointerId);cameraTouches.delete(e.pointerId);
    if(!from||Math.hypot(e.clientX-from[0],e.clientY-from[1])>12||!cameraButton.contains(document.elementFromPoint(e.clientX,e.clientY)))return;
    cameraButton.click();
  });
  const soundBtn=document.createElement('button');
  soundBtn.type='button';soundBtn.id='scavenge-sound';
  let audible=true;
  const soundKey='iron-harbor:audio:v1';
  try{if(storage?.getItem(soundKey)==='off')audible=salvageSound.toggle();}catch{}
  function updateSound(){
    soundBtn.setAttribute('aria-pressed',String(audible));
    soundBtn.textContent='効果音：'+(audible?'入':'切');
  }
  updateSound();
  soundBtn.addEventListener('click',()=>{
    audible=salvageSound.toggle();updateSound();
    if(audible)salvageSound.clank(.85);
    try{storage?.setItem(soundKey,audible?'on':'off');}catch{}
  });
  const unlockAudio=event=>{
    if(!audible||host.paused||event.repeat)return;
    if(event.type==='keydown'||event.target?.closest?.('#field-driving,.adventure-buttons'))salvageSound.unlock();
  };
  for(const kind of ['pointerdown','pointerup','keydown'])document.addEventListener(kind,unlockAudio,{capture:true});
  const saveNote=document.createElement('small');
  const recoveryNote=protectedSave
    ?(fromBackup?'予備記録で再開。元の記録を保護中。保存できません。':'記録を読み込めません。元の記録を保護中。保存できません。')
    :fromBackup?'工房の予備記録から再開しました。':'';
  const backupMessage='主記録は保存しました。予備は更新できませんでした。';
  let backupStale=false,lastSaveOK=!!storage;
  function saveProfile(next){
    if(!storage||conflictNow())return false;
    const result=garage.saveWorkshopStatus(storage,next);
    // A blocked backup write may be a rival tab, not a capacity error.
    if(conflictNow())return false;
    if(result.backup==='stale')backupStale=true;
    if(result.backup==='updated')backupStale=false;
    return result.ok;
  }
  function saveStatus(ok,initial=false){
    lastSaveOK=ok;
    saveNote.textContent=guard?.conflict?conflictNote:
      protectedSave||(initial&&fromBackup)?recoveryNote:
      ok?(backupStale?backupMessage:'帰還と製作・装備はこの端末に自動保存'):'保存できません。再読込すると未保存の変更が失われます。';
    if(!ok||guard?.conflict||backupStale)saveNote.setAttribute('role','alert');else saveNote.removeAttribute('role');
  }
  saveStatus(!!storage,true);
  document.querySelector('#field-features')?.append(soundBtn,saveNote);
  const status=nav.querySelector('.adventure-status'),buttons=[...nav.querySelectorAll('[data-power]')];
  
    const rescue=nav.querySelector('[data-rescue]');
  rescue.addEventListener('click',()=>{
    if(evac.mode!=='down')return;
    const home=host.markers?.find?.(m=>m.id==='workshop')??{x:0,z:0};
    state.x=home.x;state.z=home.z;state.speed=0;state.drift=0;state.heading=0;
    state.turnTarget=null;state.destination=null;state.hold='workshop';hold.reset();
    // The normal arrival on the next tick deposits field and monster cargo together.
    tell(cargoCount(latest)>0
      ?'工房に救援を頼んだ。集めた素材は持ち帰れた'
      :'救援で工房に帰着。車を修理した');
    push('rescue');
  });
  const hold=controlsFor(['main','secondary','special','interact']);
  const keyMap={KeyF:'main',Digit2:'secondary',Digit3:'special',KeyG:'interact'};
  const inputDown=e=>{
    if(!host.paused&&!bench&&keyMap[e.code]&&!e.repeat){e.preventDefault();salvageSound.unlock();hold.start(keyMap[e.code],e.code);}
  };
  const inputUp=e=>{if(keyMap[e.code])hold.end(e.code);};
  window.addEventListener('blur',hold.reset);
  // Some mobile browsers preserve pointer capture across a rotation or page cache.
  window.addEventListener('orientationchange',hold.reset);
  globalThis.screen?.orientation?.addEventListener?.('change',hold.reset);
  window.addEventListener('pagehide',hold.reset);
  document.addEventListener('visibilitychange',hold.reset);
  document.querySelector('#field-map-toggle')?.addEventListener('click',hold.reset);
  document.addEventListener('keydown',inputDown);
  document.addEventListener('keyup',inputUp);
  for(const b of buttons){
    const k=b.dataset.power;
    b.addEventListener('pointerdown',e=>{if(bench)return;e.preventDefault();salvageSound.unlock();b.setPointerCapture(e.pointerId);hold.start(k,e.pointerId);});
    for(const name of ['pointerup','pointercancel','lostpointercapture']) b.addEventListener(name,e=>hold.end(e.pointerId));
    b.addEventListener('click',e=>{if(e.detail===0&&!bench){salvageSound.unlock();hold.start(k,'accessible');hold.end('accessible');}});
  }
  function refreshRide(noRepair=false){
    const hp=battle.hp;
    current=rideWithCrew();state.hasGear=current.armorId!=='bare';
    state.driveProfile=current;
    hunt.setLoadout(battle,current);
    if(noRepair)battle.hp=Math.min(hp,battle.maxHp);
  }
  function apply(next,preSaved=false){
    if(conflictNow()){wrote=false;showConflict();return false;}
    profileSave=next;state.sluicePaid=excavationPaid(next,SLUICE_RECEIPT);
    if(state.dryRuinPreview)state.dryRuinPaid=excavationPaid(next,DRY_RUIN_RECEIPT);
    refreshRide();
    wrote=preSaved||saveProfile(next);
    clearRegisteredRelicCargo(storage,next,wrote);
    saveStatus(wrote);
    if(guard?.conflict)showConflict();
    else if((!wrote||backupStale)&&!bench)tell(saveNote.textContent);
    return wrote;
  }
  function tell(text,ms){host.toast?.(text,ms);}
  function conflictNow(){guard?.check();return !!guard?.conflict;}
  function showConflict(){
    saveStatus(false);
    if(bench?.setStorageConflict)bench.setStorageConflict(conflictNote);
    else tell(conflictNote,12000);
  }
  function onStoreChange(e){
    if(e.storageArea===sourceStorage&&guard?.watches(e.key)&&conflictNow())showConflict();
  }
  globalThis.addEventListener('storage',onStoreChange);
  if(recoveryNote||resumedResin)Promise.resolve(host.ready).then(()=>{
    if(conflictNow()){showConflict();return;}
    tell(recoveryNote+(resumedResin?(recoveryNote?'樹皮市から工房へ。':'積み荷を復元。樹皮市の停車位置から、街道を走って工房へ。'):''),
      protectedSave?6500:4400);
  });
  let roadSerial=0;
  host.setRoadCargoGate?.((type,marker)=>{
    const id=roadCarry.checkpointKind(type,marker);
    if(!id)return true;
    const next=roadCarry.rememberRoadCargo(profileSave,kit,id,runId+':'+(++roadSerial));
    if(next===profileSave)return false;
    if(!saveProfile(next)){
      if(guard?.conflict)showConflict();
      else tell('荷台を保存できないため、まだ積み込んでいません。',3600);
      return false;
    }
    // A pickup has no reason to refresh the ride, refill health or announce a delivery.
    profileSave=next;saveStatus(true);return true;
  });
  function push(type,extras={}){events.push({type,...extras});if(events.length>80)events.shift();}
  // One visit-only UI cue, not a new receipt, save flag, or inventory field.
  let freshChassis=null, pendingReturnSummary=null;
  function addReceipt(id,materials={},chassis=null,uniqueId=null,keepMixedGrade=false,roadIds=[]){
    if(!Object.values(materials).some(n=>n>0)&&!chassis)return false;
    const packet=receipt(runId,id,materials,chassis);
    const before=profileSave;
    // Preserve the pre-sluice grades of a mixed dig: the old batch ID seeded
    // them. This is a pure calculation; only the actual packet gets saved.
    if(keepMixedGrade){
      const legacy=garage.receiveLoot(before,{...packet,id:keepMixedGrade});
      if(legacy!==before)packet.quality=Object.fromEntries(Object.entries(legacy.lastDelivery.quality).filter(([,n])=>n>0));
    }
    if(uniqueId)packet.id=uniqueId;
    let next=garage.receiveLoot(before,packet);
    if(next===before||next.returns===before.returns)return false;
    const tracked=roadIds.length>0;
    if(tracked){
      next=roadCarry.removeReturnedRoadCargo(next,roadIds);
      // Don't clear the truck or award the inventory unless both fit the same save.
      if(!saveProfile(next)){if(guard?.conflict)showConflict();return false;}
    }
    const saved=apply(next,tracked);
    if(!saved&&guard?.conflict)return false;
    const summary=confirmedReturnSummary(before,next,saved);
    if(summary)pendingReturnSummary=summary;
    if(saved&&next.lastDelivery.chassis==='skiff')freshChassis='skiff';
    push('craft_delivery',{materials:packet.materials,chassis});return true;
  }
  const holder=document.createElement('div');holder.className='adventure-workbench';holder.hidden=true;document.body.append(holder);
  function closeBench(next=profileSave){
    const saved=apply(next);
    // Destroy restores the opener's focus. Its controls must be reachable first.
    const hud=document.querySelector('#field-hud');if(hud)hud.inert=false;
    nav.hidden=false;bench?.destroy();bench=null;holder.hidden=true;
    if(state.atHome&&state.stage==='home'&&!state.destination){
      state.stage='outbound';state.turnTarget=0;state.speed=0;state.drift=0;state.hold=null;
    }
    document.querySelector('#field-message').hidden=true;
    host.setPaused?.(false);hold.reset();push('workshop_closed');
    if(guard?.conflict)showConflict();
    else if(!saved||backupStale)tell(saveNote.textContent,6500);
  }
  function lockHud(){
    const hud=document.querySelector('#field-hud');if(hud)hud.inert=true;
    nav.hidden=true;
  }
  function clearFieldMount(){
    if(fieldKit.fieldActiveId(kit)==='bare')return true;
    const next=fieldKit.equipFieldPart(profileSave,kit,'bare');
    if(next===kit||!fieldKit.writeFieldKit(storage,next))return false;
    kit=next;refreshRide(true);return true;
  }
  function openBench(){
    if(bench)return;
    host.setPaused?.(true);holder.hidden=false;hold.reset();push('workshop_opened');
    const returnSummary=conflictNow()?null:pendingReturnSummary;
    pendingReturnSummary=null; // One garage visit per new, saved unload; reload never revives it.
    bench=mountWorkshop(holder,{state:profileSave,newChassis:freshChassis,returnSummary,onBeat:salvageSound.beat,storageWarning:!lastSaveOK,backupWarning:()=>backupStale?backupMessage:"",
      getStorageConflict:()=>conflictNow()?conflictNote:'',
      fieldArmor:()=>fieldKit.fieldActiveId(kit)!=='bare',
      fieldPacked:id=>fieldKit.isPacked(kit,id),
      fieldPackedActive:id=>fieldKit.isPackedActive(kit,id),
      packField(id,carry){
        const next=fieldKit.setCarriedPart(profileSave,kit,id,carry);
        if(next===kit||!fieldKit.writeFieldKit(storage,next))return false;
        kit=next;return true;
      },
      fieldFit:(next,proposal)=>fieldKit.fieldFit({...next,equipped:{...next.equipped,...proposal}},kit,fieldKit.fieldActiveId(kit)),
      clearFieldArmor:clearFieldMount,onChange(next){return apply(next);},onLeave(next){closeBench(next??profileSave);}});
    freshChassis=null;
    // Mount remembers the current focus before hiding its original controls.
    lockHud();
  }
  const hasFieldSpool=()=>!!state.cargoGoods?.[FIELD_SPOOL.good];
  const rawTruck=()=>fieldKit.rawFieldMaterials(battle.cargo,scrapCarried,hasFieldSpool());
  const onTruck=()=>Object.fromEntries(Object.entries(rawTruck()).map(([id,n])=>[id,n+(state.digCargo[id]??0)]));
  function closeFieldBench(){
    const hud=document.querySelector('#field-hud');if(hud)hud.inert=false;
    nav.hidden=false;bench?.destroy();bench=null;holder.hidden=true;
    host.setPaused?.(false);hold.reset();push('field_garage_closed');
  }
  function openFieldBench(){
    if(bench||state.atHome||Math.abs(state.speed)>=1.2||state.turnTarget!==null)return;
    host.setPaused?.(true);holder.hidden=false;hold.reset();
    bench=mountFieldBench(holder,{kit:()=>kit,stock:onTruck,leave:closeFieldBench,
      active:()=>fieldKit.fieldActiveId(kit),parts:()=>fieldKit.availableFieldParts(profileSave,kit),
      quote:(recipe,coil)=>fieldKit.fieldQuote(kit,onTruck(),recipe,coil),
      fit:id=>fieldKit.fieldFit(profileSave,kit,id),
      make(recipe,coil){
        const made=fieldKit.forgeFieldPart(kit,onTruck(),recipe,coil);
        if(!made.ok)return {ok:false,reason:'車上素材が足りない。'};
        const raw=rawTruck(),ids=Object.keys(made.cost);
        const digUse=Object.fromEntries(ids.map(id=>[id,Math.max(0,made.cost[id]-raw[id])]));
        const rawCost=Object.fromEntries(ids.map(id=>[id,made.cost[id]-digUse[id]]));
        const use=fieldKit.allocateFieldMaterials(rawCost,battle.cargo,scrapCarried,hasFieldSpool());
        if(!use||ids.some(id=>digUse[id]>(state.digCargo[id]??0)))return {ok:false,reason:'車上素材が変わった。'};
        // The finished part and the persistent excavation deduction share one write.
        // Ordinary truck cargo is consumed in memory only after the write succeeds.
        let next=ids.some(id=>digUse[id])?{...made.state,digSpent:Object.fromEntries(ids.map(
          id=>[id,(kit.digSpent?.[id]??0)+digUse[id]]))}:made.state;
        if(use.spool)next=roadCarry.consumeRoadSpool(next,kit,profileSave);
        if(!fieldKit.writeFieldKit(storage,next))return {ok:false,reason:'携行装備を保存できないため、素材は使っていない。'};
        for(const k of Object.keys(use.battle))battle.cargo[k]-=use.battle[k];
        scrapCarried-=use.looseScrap;state.cargo=Math.max(0,state.cargo-use.looseScrap);
        if(use.spool)delete state.cargoGoods[FIELD_SPOOL.good];
        kit=next;syncExcavation();
        state.hasPickedParts=Object.values(battle.cargo).some(n=>n>0)||Object.values(state.digCargo).some(n=>n>0);
        push('field_garage_craft',{id:made.part.id,materials:made.cost});return {...made,state:next};
      },
      mount(id){
        const next=fieldKit.equipFieldPart(profileSave,kit,id);
        if(next===kit||!fieldKit.writeFieldKit(storage,next))return false;
        kit=next;refreshRide(true);push('field_garage_equipped',{id});return true;
      }});
    lockHud();push('field_garage_opened');
  }
  const fieldMessage=document.querySelector('#field-message');
  let firstGuideUntil=0;
  const canForgeFirst=()=>current.armorId==='bare'
    && (profileSave.inventory?.scrap??0)>=(garage.RECIPES?.patch?.cost?.scrap??2);
  const radio=firstDockNote(storage,()=>performance.now(),()=>{
    tell(buildDockNote(canForgeFirst()),3000);
  });
  function openDigBench(){
    if(bench||state.atHome||Math.abs(state.speed)>=1.2||state.turnTarget!==null)return;
    host.setPaused?.(true);holder.hidden=false;hold.reset();
    bench=mountDig(holder,{
      status:()=>excavation,
      open(){
        if(excavation.open)return true;
        const next=writeDig(storage,true,false);if(!next)return false;
        excavation=next;syncExcavation();host.reportExcavation?.(DIG_GALLERY);return true;
      },
      collect(){
        if(!excavation.open||excavation.collected)return false;
        const next=writeDig(storage,true,true);if(!next)return false;
        excavation=next;syncExcavation();push('excavation_loaded',{id:DIG_GALLERY.id});
        tell('荷台へ：'+excavationMaterialNote()+'。入坑するか、持ち帰れる。',2400);return true;
      },
      leave(){
        const hud=document.querySelector('#field-hud');if(hud)hud.inert=false;
        nav.hidden=false;bench?.destroy();bench=null;holder.hidden=true;
        host.setPaused?.(false);hold.reset();
      },
    });
    const hud=document.querySelector('#field-hud');if(hud)hud.inert=true;
    nav.hidden=true;
  }
  function onField(e){
    if(e.type==='railCrush')salvageSound.crunch();
    if(e.type==='recover-partner'){
      if(recoverPartner(evac,player())){
        state.partnerRecoverable=false;
        tell('ポンコを回収した。工房へ連れて帰ろう。');push('partner_recovered');
      }
      return;
    }
    if(e.type==='depart'||(e.type==='fast-travel'&&!state.atHome))pendingReturnSummary=null;
    if(e.type==='dry-ruin-find'&&e.marker?.id===DRY_RUIN.id){
      if(takeDryRuinCoil(state))tell('碍子に残った銅線を積んだ。工房で導線束 ×1',2600);
      return;
    }
    if(e.type==='salt-cache-found'&&e.marker?.id===SALT_CACHE.id){
      if(state.saltCacheCollected)return;
      if(!writeSaltCache(storage)){tell('発掘を保存できません。荷台には積んでいません');return;}
      saltClaimed=true;syncSaltCache();
      tell('整備箱から鉄殻 ×1。荷台に積んだ');
      return;
    }
    if(e.type==='excavation-open'&&e.marker?.id===DIG_GALLERY.id){openDigBench();return;}
    if(e.type==='fast-travel'){
      hold.reset();
      return; // no receipt, repair, quest proof or visit stamp
    }
    if(e.type==='field-garage'&&e.marker?.id==='fieldGarage'){openFieldBench();return;}
    if(e.type==='discover'||e.type==='town')stampSurvey(state.survey,e.marker?.id,1,storage);
    if(e.type==='town'&&Object.hasOwn(ROUTES,e.marker?.id)){
      const route=ROUTES[e.marker.id];
      tell(route.good+'を積んだ。工房に戻ると'+garage.MATERIALS[route.material]+' ×'+route.amount);
    }
    if(e.type==='salvage'&&!scrapTaken){
      scrapTaken=true;scrapCarried=2;
      push('field_salvage');
      salvageSound.pull();
    }
    if((e.type==='ruin'||e.type==='excavate')&&e.marker?.id==='relay'&&!ruinTaken&&!profileSave.garage.includes('skiff')){
      ruinTaken=true;
      const kept=rememberRelicCargo(storage);
      push('rusted_chassis');
      tell(kept?'地面に埋もれた旧式車台を発見。帰還して登録':
        '旧式車台を積んだ。保存できないため、再読込せずに工房へ',4300);
    }
    if(e.type==='workshop'||e.type==='return'||e.type==='arrive'){
      if(conflictNow()){
        if(e.type==='return')e.deferDelivery=true;
        showConflict();return;
      }
      const roadIds=e.type==='return'?roadCarry.roadCargoReturned(profileSave,kit,e.goods):[];
      const mendingPartner=evac.robot.status==='carried';
      const repairing=evac.mode!=='vehicle';
      // Keep battle and loose cargo until an atomic persisted return has succeeded.
      const loot=roadIds.length?{...battle.cargo}:(hunt.returnCargo(battle,player())??{});
      const town=e.type==='return'?townSupplies(e.goods):[];
      const materials={scrap:(loot.scrap??0)+scrapCarried,shell:loot.shell??0,coil:loot.coil??0};
      for(const row of town)materials[row.material]+=row.amount;
      const foundDig=Object.values(state.digCargo).some(n=>n>0),foundSalt=pendingSaltCache(saltClaimed,profileSave);
      if(foundDig)for(const id of Object.keys(state.digCargo))materials[id]+=state.digCargo[id];
      if(foundSalt)materials.shell++;
      const sluiceScrap=e.type==='return'&&!state.sluicePaid?looseSluiceScrap(e.goods):0;
      materials.scrap+=sluiceScrap;
      const dryCoil=e.type==='return'&&state.dryRuinPreview&&!state.dryRuinPaid?looseDryRuinCoil(e.goods):0;
      materials.coil+=dryCoil;
      const legacyGrade=sluiceScrap&&excavationBatchId(foundDig,foundSalt)
        ||dryCoil&&excavationBatchId(foundDig,foundSalt,sluiceScrap>0);
      const accepted=addReceipt('return-'+(++stepCount),materials,ruinTaken?'skiff':null,excavationBatchId(foundDig,foundSalt,sluiceScrap>0,dryCoil>0),legacyGrade,roadIds);
      if(roadIds.length&&!accepted){
        e.deferDelivery=true;
        if(guard?.conflict)showConflict();
        else tell('納品を保存できません。積み荷はそのまま。「納品して工房へ」で再試行。',4400);
        return;
      }
      if(roadIds.length)hunt.returnCargo(battle,player());
      if(repairing&&evac.mode==='vehicle'){
        hold.reset();state.evacuationMode='vehicle';state.disabled=false;
        if(!mendingPartner)tell('工房で車体を修理した。');
      }
      if(mendingPartner&&evac.robot.status==='seated'){
        refreshRide(true);
        const saved=saveStranded(evac,storage);
        tell(saved?'ポンコを修理した。':'ポンコを修理した。この端末には修理を保存できなかった。');
        push('partner_repaired');
      }
      if(accepted){
        if(foundDig)syncExcavation();
        if(foundSalt)syncSaltCache();
        if(sluiceScrap)delete state.cargoGoods[SLUICE_CARGO];
        if(dryCoil)delete state.cargoGoods[DRY_RUIN.good];
        scrapTaken=false;scrapCarried=0;ruinTaken=false;
        for(const row of town)stampSurvey(state.survey,row.id,2,storage);
        if(e.type==='return'&&wrote&&!backupStale){
          // Replace the ordinary arrival line; do not announce the inventory total.
          const given=profileSave.lastDelivery.materials;
          const entries=Object.entries(garage.MATERIALS)
            .filter(([id])=>given[id]>0).map(([id,name])=>name+'+'+given[id]);
          if(entries.length){
            const receiptMs=town.length?2600:1700;
            // Leave the existing actionable guide readable between the first
            // receipt and optional radio. Never stack another HUD panel.
            if(profileSave.returns===1&&!profileSave.parts.length&&canForgeFirst())
              firstGuideUntil=performance.now()+receiptMs+2400;
            tell('今回の納品：'+entries.join('・'),receiptMs);
          }else if(profileSave.lastDelivery.chassis==='skiff'){
            tell('渡り車を登録。工房の「車台」で乗り換え',1700);
          }
          radio.arrive();
        }
      }
      if(e.type==='arrive'&&scrapTaken&&scrapCarried===0){
        // A garage can use the last iron from the starter pile. Permit it to
        // be collected on the next sortie even when this return had no receipt.
        scrapTaken=false;state.sourced=[];
      }
      if(pendingMainPractice&&e.type!=='arrive'){
        const practiced=addMainPractice(profileSave,pendingMainPractice);
        if(practiced===profileSave){pendingMainPractice=0;}
        else if(saveProfile(practiced)){
          profileSave=practiced;pendingMainPractice=0;refreshRide(true);
        }
      }
      if(e.type==='workshop')openBench();
    }
  }
  host.on('event',onField);
  const hooks={
    canSee(...args){return host.canSee?host.canSee(...args):true;},
    heightAt(x,z){return host.heightAt(x,z);},
    isBlocked(...args){return host.isBlocked?host.isBlocked(...args):false;},
    get tier(){return state.tier??state.lensTier??(typeof state.lens==='number'?state.lens:0);},
  };
  const showPickup=pickupRibbon((node,ms)=>host.toast?.(node,ms),hunt.MATERIAL_NAMES);
  const cargoCount=data=>Object.values(data.cargo??{}).reduce((a,b)=>a+b,0)
    +scrapCarried+Object.keys(state.cargoGoods??{}).length+Object.values(state.digCargo??{}).reduce((a,b)=>a+b,0);
  let lastStatus='';
  function syncVisual(data){
    if(!data)return;
    const byId=new Set();
    for(const m of data.enemies??[]){
      if(m.size!=='small')continue;
      byId.add(m.id);
      let group=skins.get(m.id);
      if(!group&&(art.scuttler||art.skipper)&&m.visible!==false){
        const design=m.kind==='limpet'?art.limpet:m.kind==='skipper'?(art.skipper??art.scuttler):(art.scuttler??art.skipper);
        group=[...skins.values()].includes(design)?design.clone(true):design;
        skins.set(m.id,group);scene.add(group);
      }
      if(group){
        group.visible=m.visible!==false&&m.hp>0;
        // A springback's shadow follows its footprint, not the height of its airborne body.
        const airborne=m.kind==='skipper';
        const y=host.heightAt(m.x,m.z);
        group.position.set(m.x,y+(airborne?0:(m.lift??0)),m.z);
        if(airborne)moveSpringback(group,m,state.time??0);
        if(m.kind==='limpet')moveLimpet(group,m);
        const shadow=group.getObjectByName('接地影');
        if(shadow&&airborne){
          const strength=1-.16*Math.min(1,(m.lift??0)/.95);
          shadow.scale.set(strength,strength,1);
          // In actor-local space, tilt the planar shadow to the sampled ground.
          const c=Math.cos(m.heading),s=Math.sin(m.heading);
          const h=(x,z)=>host.heightAt(m.x+x,m.z+z);
          const gx=(h(c,s)-h(-c,-s))*.5;
          const gz=(h(-s,c)-h(s,-c))*.5;
          shadow.rotation.set(-Math.PI/2,0,0);
          shadow.rotateX(-Math.atan(gz));shadow.rotateY(-Math.atan(gx));
          shadow.position.y=.057;
        }
        group.rotation.y=-m.heading;
        const amount=m.pose==='windup'?.93:1;
        const s=m.size==='medium'?1.8:1;
        group.scale.set(s,s*amount,s);
      }
    }
    for(const [id,g] of skins){if(!byId.has(id)&&!linger.has(id))g.visible=false;}
    salvage.sync(data.drops??[]);
    if(data.circle){
      const {x,z,r}=data.circle;
      const gunView=state.crewView!=='drive'&&!state.tier;
      ring.visible=!gunView&&!data.atHome&&!data.disabled&&(data.focus!=null||hold.peek('main'));
      groundRing.visible=gunView&&!data.atHome&&!data.disabled;
      if(groundRing.visible){
        for(let i=0;i<72;i++){
          const a=i/72*Math.PI*2,qx=x+Math.cos(a)*r,qz=z+Math.sin(a)*r,k=i*3;
          groundRingPoints[k]=qx;groundRingPoints[k+1]=host.heightAt(qx,qz)+.13;groundRingPoints[k+2]=qz;
        }
        groundRingGeometry.attributes.position.needsUpdate=true;
        groundRingPaint.color.set(data.focus!=null?0xffd688:0xb7aa79);
      }
      ring.position.set(x,host.heightAt(x,z)+.1,z);ring.scale.set(r,r,1);
      ringMat.color.set(data.focus!=null?0xefc880:0xc2b08b);
    }
    // Name the restriction in the same HUD, only while a matching good is held.
    // Ordinary salvage and relics still contribute to the shared cargo total.
    const townCargo=townCargoNames.filter(name=>state.cargoGoods?.[name]>0),marked=hasRoadReturnCargo(state);
    const roadLabel=townCargo.length===1&&!marked?'　陸送：'+townCargo[0]
      :townCargo.length||marked?'　陸送品あり':'';
    const life=evac.mode==='vehicle'?'耐久 '+Math.ceil(data.hp??100)+' / '+(data.maxHp??100):'徒歩　体力 '+evac.hp+' / '+FOOT_HP;
    const robot=evac.robot.status==='stranded'?'　ポンコ停止':evac.robot.status==='carried'?'　ポンコ回収済':'';
    const text=life+robot+roadLabel+'　積荷 '+cargoCount(data);
    if(text!==lastStatus){status.textContent=text;lastStatus=text;}
    for(const btn of buttons)btn.hidden=data.disabled;
    rescue.hidden=evac.mode!=='down';
    state.evacuationMode=evac.mode;state.disabled=data.disabled;
    state.partnerRecoverable=canRecoverPartner(evac,player());
    state.evacuationSnapshot=data.evacuation;
    state.hasPickedParts=Object.values(data.cargo??{}).some(n=>n>0)||Object.values(state.digCargo??{}).some(n=>n>0);
  }
  host.on('step',({dt})=>{
    if(bench)return;
    const px=state.x,pz=state.z;
    const input=hold.sample();
    // Ask the existing encounter rules to collect; they alone validate line of sight,
    // distance, breakdown and each one-time claim. Driving inputs are untouched.
    // A drop created this tick can already be inside the moving pickup radius.
    if(battle.drops.length||input.main)input.interact=true;
    latest=hunt.tick(battle,dt,player(),input,hooks);
    if(!latest)return; if(evac.mode==='down')state.speed=0;
    const target=latest.focus;
    state.seatFocus=target?{x:target.x,z:target.z,y:host.heightAt(target.x,target.z)+target.lift+hunt.CATALOG[target.kind].eye}:null;
    let picked=null;
    for(const e of latest.events??[]){
      if(e.type==='pulse'&&input.main&&current.playerMain)
        pendingMainPractice=Math.min(MAX_MAIN_PRACTICE,pendingMainPractice+1);
      push(e.type);
      if(e.type==='main_fx'){
        const t=e.target;
        const {origin,yaw,pitch}=e.aim??{origin:{x:px,y:state.y+2.3,z:pz},yaw:state.heading,pitch:0};
        const hx=Math.sin(yaw)*Math.cos(pitch),hz=-Math.cos(yaw)*Math.cos(pitch),hy=Math.sin(pitch);
        const to=t?{x:t.x,y:host.heightAt(t.x,t.z)+t.lift+t.eye,z:t.z}:null;
        const startYaw=t?Math.atan2(t.x-origin.x,origin.z-t.z):yaw;
        const startPitch=t?Math.atan2(to.y-origin.y,Math.hypot(t.x-origin.x,t.z-origin.z)):pitch;
        const offset=e.aim?1.25:1.8;
        const from={x:origin.x+Math.sin(startYaw)*Math.cos(startPitch)*offset,
          y:origin.y+Math.sin(startPitch)*offset-(e.aim ? .32 : 0),z:origin.z-Math.cos(startYaw)*Math.cos(startPitch)*offset};
        let end=to,landed=!!t;
        if(!end){
          for(let n=3;n<=24;n++){
            const x=origin.x+hx*n,y=origin.y+hy*n,z=origin.z+hz*n,floor=host.heightAt(x,z)+.14;
            end={x,y:Math.max(y,floor),z};
            if(y<=floor){landed=true;break}
            if(host.isBlocked?.(x,z,.1)&&y<floor+2.0){landed=true;break}
          }
        }
        salvageSound.fire();
        const arrival={effect:null};
        if(t)arrivingShots.set(t.id,arrival);
        shotArt.fire({from,to:end,impact:landed?()=>{
          impactMark.position.set(end.x,end.y,end.z);cueLife=.39;cueImpact=true;
          if(t&&arrivingShots.get(t.id)===arrival)arrivingShots.delete(t.id);
          arrival.effect?.();
        }:null});
      }
      if(e.type==='drop'){
        const m=battle.enemies.find(o=>o.id===e.enemyId);
        const drop=latest.drops.find(d=>d.id===e.id)??(m&&{id:e.id,x:m.x,z:m.z,materials:e.materials,visible:true});
        if(drop)salvage.spawned(drop);
        if(m?.size==='small'){
          const burst=()=>{linger.delete(m.id);const skin=skins.get(m.id);if(skin)skin.visible=false;
            if(debris.burst(m,m.x-px,m.z-pz))push('small_shatter',{id:m.id});};
          const arrival=arrivingShots.get(m.id);
          if(arrival){linger.add(m.id);arrival.effect=burst;}
          else burst();
        }

      }
      if(['dazed','special'].includes(e.type)&&latest.circle){
        const {x,z,r}=latest.circle;
        cueLife=.34;cueImpact=e.type==='pulse';
        cueSize=r*(e.type==='special'?1.22:.69);
        if(cueImpact)impactMark.position.set(e.x,host.heightAt(e.x,e.z)+e.lift+e.eye,e.z);
        else cue.position.set(x,host.heightAt(x,z)+.24,z);
        cueMaterial.color.set(e.type==='pulse'?0xffbb71:e.type==='special'?0x9dd1dc:0xb8a8e6);
      }
      if(e.type==='claimed'){
        if(salvage.claim(e.id)){salvageSound.pull();push('salvage_pulled',{id:e.id});}
        if(!latest.disabled&&state.hold!=='salvage'){
          picked??={};
          for(const [k,n] of Object.entries(e.materials))picked[k]=(picked[k]??0)+n;
        }
      }
      if(e.type==='breakdown'){
        const land=evacuationLanding(evac.wreck,state.heading,hooks.isBlocked);
        Object.assign(state,land.boy);state.y=host.heightAt(state.x,state.z);
        if(evac.robot.status==='following')Object.assign(evac.robot,land.robot);
        state.speed=state.drift=0;state.turnTarget=null;state.hold=null;
        state.destination='home';state.tier=0;state.thermal=false;state.crewView='drive';hold.reset();
        tell('車体大破。ポンコと徒歩で工房へ戻ろう。',3200);
      }
      if(e.type==='partner_stranded'){
        const kept=!conflictNow()&&saveStranded(evac,storage);
        tell(kept?'ポンコが停止。拾うか、工房に戻ってから回収できる。':'ポンコが停止。このセッションのうちに回収しよう。',3400);
      }
      if(e.type==='foot_down'){hold.reset();tell('動けない。「工房へ救援」で撤退。');}
    }
    if(picked)showPickup(picked,cargoCount(latest));
    syncVisual(latest);
  });
    host.on('render',({dt=1/60}={})=>{
    radio.update({atDock:state.atHome&&state.stage==='home',paused:host.paused||!!bench,busy:!fieldMessage?.hidden||performance.now()<firstGuideUntil});
    if(feet===null&&host.giantRoot&&art.alignGiant)
      feet=art.alignGiant((x,z)=>host.heightAt(x,z));
    const detailed=(hooks.tier>=2)||Math.hypot((host.giantRoot?.position.x??67)-state.x,(host.giantRoot?.position.z??-755)-state.z)<255;
    if(detailed!==wideDetail){for(const o of fine)o.visible=detailed;wideDetail=detailed;}
    if(!host.paused){shotArt.update(dt);debris.update(dt);salvage.update(dt,state);}
    showView();
    const gunView=state.crewView!=='drive'&&!state.tier&&!latest?.disabled;
    const target=latest?.focus;
    const active=seatedAim(),label=state.seatManual?'補助に戻す':'照準：補助';
    seatTools.hidden=!active;reticle.hidden=!active||!state.seatManual;
    if(!active)drag=null;
    if(assist.textContent!==label)assist.textContent=label;
    focusMark.visible=Boolean(gunView&&target);
    if(focusMark.visible){
      focusMark.position.set(target.x,host.heightAt(target.x,target.z)+target.lift+hunt.CATALOG[target.kind].eye,target.z);
      focusMark.quaternion.copy(host.camera.quaternion);
      focusMark.scale.setScalar(target.size==='small'?.83:target.size==='medium'?1.5:2.6);
    }
    if(cueLife>0){
      cueLife=Math.max(0,cueLife-dt);const t=1-Math.min(1,cueLife/(cueImpact ? .39 : .34));
      cue.visible=!cueImpact&&cueLife>0;cueMaterial.opacity=(1-t)*.59;
      cue.scale.setScalar(cueSize*(.55+t*.82));
      impactMark.visible=cueImpact&&cueLife>0;
      impactMark.quaternion.copy(host.camera.quaternion);
      impactMark.material.opacity=(1-t)*.94;
      impactMark.scale.setScalar(.43+t*1.72);
    }
    evacArt.update(evac,state);
    art.update?.({
      time:state.time??0,distance:state.distance??0,steering:state.steering??0,speed:state.speed??0,
      light:state.day??1,armor:current.armor,chassis:current.chassis,
      alert:state.stage==='overlook',thermal:!!state.thermal,
      companionSeated:evac.robot.status==='seated'
    });
  });
  return host.adventure={state:battle,getProfile:()=>profileSave,dispose(){globalThis.removeEventListener('storage',onStoreChange);shotArt.dispose();reticle.remove();nav.remove();
  canvas.removeEventListener('pointerdown',startAim);canvas.removeEventListener('pointermove',moveAim);
  for(const evt of ['pointerup','pointercancel','lostpointercapture'])canvas.removeEventListener(evt,endAim);
  window.removeEventListener('blur',resetAimDrag);window.removeEventListener('orientationchange',resetAimDrag);
  debris.dispose();salvage.dispose();salvageSound.dispose();evacArt.dispose();scene.remove(focusMark,impactMark,groundRing);groundRingGeometry.dispose();groundRingPaint.dispose();focusMark.geometry.dispose();focusMat.dispose();impactMark.geometry.dispose();impactMark.material.dispose();for(const k of ['pointerdown','pointerup','keydown'])document.removeEventListener(k,unlockAudio,{capture:true});}};
}