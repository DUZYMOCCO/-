import {rubbleSalvageDrop} from '../docs/regions-20261226/rubble/private-rubble-r180/rubble-road-arrival.js';
import {REAR_GAUGE,rearGaugeCameraView,rearGaugeVisibility} from '../05_art/cart.js';
import {seatTap,mainShotNote,currentShot,seatWeapon,hullPickCandidate} from './seat-controls.js';
import {POST,canBoard} from '../04_encounters/town-watch.js';
import {createDefense as createRaidDefense,readDefense,restoreDefense,writeDefense,claimDefenseReward,devDefenseSeed,defenseOutcome,defenseHud,setRaidContext} from '../04_encounters/town-defense.js';
import {RAID_CUE_TEXT,devRaidOrdinal,devRaidStory,raidStoryEligible} from '../04_encounters/raid-progression.js';
import {createDefense as createCitizenDefense,setPhase as setCitizenPhase,stepDefense as stepCitizenDefense,defenseView as citizenView,ROLES as CITIZEN_ROLES} from '../03_field/hearth-defense.js';
import {createTownRepairs,stepTownRepairs,beginRepairRaid,readRepairs,writeRepairs,restoreRepairs,repairView} from '../04_encounters/town-repairs.js';
import {attachOutlawRaid,OUTLAW_ICON,OUTLAW_RADIO} from '../04_encounters/outlaw-raids.js';
import {moveOutlawHunter} from '../05_art/outlaw-chassis.js';
import {claimReward,inspectWreck,isWreckClaimed,openClaim,readClaims,returnClaims,wreckLabel} from './outlaw-salvage.js';
import * as minato from './minato-ledger.js';
import {createSalvagePanel} from './salvage-panel.js';
import {mountGuildBoard} from './guild-board.js';
import {recordOutlawRout} from '../04_encounters/guild-encounter.js';
import {createHearthRepairArt} from '../03_field/hearth-repair-art.js';
import {watchArt} from './town-watch-art.js';
import {seatView,mainSeat,turretSeat,seatDragAngles} from '../04_encounters/seat-aim.js';
import {createShotArt,resolveCannonEnd} from './shot-art.js';
import {createCannonInk} from './cannon-ink.js';
import * as hunt from '../04_encounters/encounters.js';
import {canRecoverPartner,recoverPartner,restoreStranded,saveStranded,evacuationLanding,FOOT_HP} from '../04_encounters/evacuation.js';
import {makeEvacuationArt} from '../05_art/evacuation-art.js';
import * as garage from '../02_workshop/workshop.js';
import {mountWorkshop} from '../02_workshop/workbench.js';
import {createExpandedRefuge as createRefugeVisit} from './hearth-town-bridge.js';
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
import {remainingDefenseCargo,rememberDefenseCargo,depositDefenseCargo,spendDefenseCargo} from './defense-reward-cargo.js';
import {RELAY as FIELD_SPOOL} from '../03_field/linebox.js';
import {SLUICE_CARGO,SLUICE_RECEIPT,looseSluiceScrap} from '../03_field/sluice-alcove.js';
import {DRY_RUIN,DRY_RUIN_RECEIPT,looseDryRuinCoil,takeDryRuinCoil} from '../03_field/dry-ruin.js';
import {createArtPack} from '../05_art/art-pack.js';
import {receipt,controlsFor} from './foundation.js';
import {fieldGarage} from '../03_field/world.js';
import {readArrivals,boardRescue,finishRescue,rescuedCount,MAX_RESCUED} from '../03_field/hearth-arrivals.js';
import {ROUTES,readSurvey,stampSurvey,townSupplies} from '../03_field/survey.js';
import {hasRoadReturnCargo} from '../03_field/fast-travel.js';
import {createDebris} from './debris.js';

import {moveLimpet} from '../05_art/limpet.js';
import {moveSpringback} from '../05_art/small-roster.js';
import {createSalvage} from './scavenge.js';
import {createSalvageMeet} from '../03_field/salvage-meet.js';
import {createRivalMeet} from '../03_field/rival-meet.js';
import {createAsaseTraceTalk,mountAsaseWaterline} from '../03_field/asase-waterline.js';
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
  // 受け入れ済みと乗車中を混同しない。新規セーブの受け入れ数はゼロ。
  const resumedPile=!resumedResin&&roadCarry.resumePileRun(profileSave,kit,state);
  const rescueLedger=readArrivals(storage);
  state.rescueAvailable=rescuedCount(rescueLedger)<MAX_RESCUED;
  if(rescueLedger.pending){
    state.rescuePassenger=rescueLedger.pending.count;state.rescueTicket=rescueLedger.pending.id;
    // The lay-by road is outside the home trigger. Never teleport the group home;
    // a mandatory resin journey keeps its own, more distant checkpoint.
    if(!resumedResin&&!resumedPile){
      const x=0,z=fieldGarage.z;
      Object.assign(state,{x,z,y:host.heightAt(x,z),surface:host.terrainAt(x,z).type,heading:Math.PI,
        speed:0,steering:0,drift:0,turnTarget:null,hold:null,atHome:false,departed:true,passed:true,
        stage:'return',trip:1,destination:'home',fastTravelDockPending:false});
    }
  }
  if(!resumedResin&&!resumedPile&&!rescueLedger.pending)
    roadCarry.resumeEncounterCargo(profileSave,kit,host);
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
  let current=rideWithCrew(), bench=null,wrote=false,scrapTaken=state.sourced.includes('salvage'),scrapCarried=roadCarry.pileRemaining(profileSave,kit),ruinTaken=restoreRelicCargo(storage,state,profileSave);
  const runId=globalThis.crypto?.randomUUID?.()??String(Date.now())+'-'+Math.random().toString(36).slice(2);
  let player=()=>({x:state.x,z:state.z,heading:state.heading,speed:state.speed,townSeat:!!state.townSeat,
    aim:state.crewView!=='drive'&&!state.tier?seatView(state,mainSeat(state.crewView),host.heightAt):null});
  const devSeed=devDefenseSeed(globalThis.location?.search,storage);
  const savedDefense=storage?readDefense(storage):null;
  // 開幕期は工房への初回納品まで襲撃が始まらない。物語の解禁は明示的な印だけ。
  const raidSearch=globalThis.location?.search??'';
  const raidStarter=()=>(profileSave.returns??0)<1;
  const defense=devSeed!=null?createRaidDefense({seed:devSeed,forced:true,grace:1.2,
      completed:devRaidOrdinal(raidSearch)??0,starter:false,storyEligible:devRaidStory(raidSearch)})
    :(restoreDefense(savedDefense)??createRaidDefense({seed:Math.floor(Math.random()*4294967295),
      starter:raidStarter(),storyEligible:raidStoryEligible(raidSearch,storage)}));
  if(devSeed==null)setRaidContext(defense,{starter:raidStarter(),storyEligible:raidStoryEligible(raidSearch,storage)});
  const battle=hunt.createEncounters({loadout:current,defense});
  Object.assign(battle.cargo,remainingDefenseCargo(profileSave,kit));
  roadCarry.restoreEncounterCargo(profileSave,kit,battle);
  if(Object.values(battle.cargo).some(n=>n>0))state.hasPickedParts=true;
  // 無法者の一団は怪物の群れと別系統。戦闘の刻みだけを借り、戦利品・賞金・
  // 北門防衛の記録には触れない（outlaw-raids.js の狭い契約）。
  // ?dev-outlaw=1 は確認用に合図を早めるだけで、結末・報酬の規則は変えない。
  const outlawDev=/[?&]dev-outlaw=1(&|$)/.test(raidSearch);
  const outlaws=attachOutlawRaid(battle,{seed:((defense.seed??1)^0x9e3779b1)>>>0,forced:outlawDev});
  // 無法者がサビバに捨てた車体。IDは保存されるので、同じ車体は何度
  // 読み込んでも同じ回収票になる。回収は自動では起きない。
  const outlawWrecks=[
    {id:'outlaw-north-01',condition:'disabled',cargo:{scrap:2,shell:0,coil:1},x:4.2,z:-217.5},
    {id:'outlaw-north-02',condition:'totaled',parts:3,cargo:{scrap:0,shell:0,coil:0},x:-4.8,z:-226.2},
  ];
  let salvageClock=0;
  // 町の補修：防衛で傷んだ設えを実シーンで無傷 → 損傷 → 修理中 → 復旧へ進める。
  // 古い記録に補修がなくても、終了済みの防衛記録から損傷を導いて修復を始める。
  let repairs=(devSeed==null&&storage?restoreRepairs(readRepairs(storage)):null)
    ??createTownRepairs({raid:defense.seed,cycle:devSeed!=null?1:0});
  if(devSeed==null)stepTownRepairs(repairs,defense,0);
  let repairSaveSig=-1;
  function repairSig(){
    return repairs.props.map(p=>p.phase==='repairing'?Math.floor(p.progress):-1).join(',');
  }
  function saveRepairs(force=false){
    if(!storage)return;
    const sig=repairSig();
    if(!force&&sig===repairSaveSig)return;
    repairSaveSig=sig;writeRepairs(storage,repairs);
  }
  // 住人とハンターの抽象行動は北門防衛の段階に追従するだけ。戦闘・HP・セーブの権限は town-defense.js が持つ。
  const citizens=createCitizenDefense(20261219);
  let citizenPhase=null;
  const defenseSigOf=()=>defense.phase+':'+defense.wave+':'+defense.resolved+':'+defense.rewarded+':'+defense.presence+':'+(defense.interrupted?1:0)
    +':'+defense.raids+':'+defense.raid+':'+defense.paidRaid+':'+(defense.plan?.blocked?1:0)+':'+(defense.storyEligible?1:0);
  let defenseSig=defenseSigOf(),defenseSaveClock=0;
  let raidCtxClock=0,raidStoryCache=raidStoryEligible(raidSearch,storage);
  if(storage)writeDefense(storage,defense);
  saveRepairs(true);
  evac=battle.evacuation;
  restoreStranded(evac,storage);
  current=rideWithCrew();hunt.setLoadout(battle,current);
  state.hasGear=current.armorId!=='bare';
  let latest=null,events=[],stepCount=0;
  state.driveProfile=current;
  const art=createArtPack(THREE,{paintSky:host.paintSky,onboardCompanion:true,rearDurabilityGauge:true});
  const rearGauge=art.car?.getObjectByName(REAR_GAUGE.name)??null;
  if(host.carRoot&&art.car){host.carRoot.clear();host.carRoot.add(art.car);}
  if(host.giantRoot&&art.giant){host.giantRoot.clear();host.giantRoot.add(art.giant);}
  // サビバの遺棄車体を実シーンにも置く（近づいた時だけ回収票が出る）。
  // 当たり判定・防衛・報酬には追加しない。倒れた無法者車台の見た目だけ。
  const wreckModels=[];
  if(art.outlaw)for(const wreck of outlawWrecks){
    const model=art.outlaw.clone(true);
    model.name='outlaw-wreck-'+wreck.id;
    model.position.set(wreck.x,host.heightAt(wreck.x,wreck.z),wreck.z);
    model.rotation.y=wreck.condition==='disabled'?1.15:2.35;
    moveOutlawHunter(model,{pose:'down'},wreck.id==='outlaw-north-01'?0:1.3);
    scene.add(model);wreckModels.push(model);
  }
  // 町の設えの表示。衝突・光・教会の薔薇窓には触れない。
  const repairArt=createHearthRepairArt(scene,{heightAt:host.heightAt});
  const evacArt=makeEvacuationArt(THREE,host,art);
  let feet=null,wideDetail=null;
  const fine=[];
  art.giant?.traverse(o=>{if(o.userData.scopeDetail===true)fine.push(o);});
  const skins=new Map();
  const shotArt=createShotArt(THREE,scene);
  const ink=createCannonInk(THREE,host,art.car);
  const muzzle=art.car?.getObjectByName('arcade-muzzle-socket'),muzzlePoint=new THREE.Vector3();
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
  let cueLife=0,cueSize=1;
  const arrivingShots=new Map(),linger=new Set();
  const focusMat=new THREE.MeshBasicMaterial({color:0xffd688,transparent:true,opacity:.91,depthWrite:false,side:THREE.DoubleSide});
  const focusMark=new THREE.Mesh(new THREE.RingGeometry(.90,1,24),focusMat);
  focusMark.name='crew-focus';focusMark.visible=false;scene.add(focusMark);
  const nav=document.createElement('aside');nav.className='adventure-tools';
  nav.setAttribute('aria-label','探索と回収');
  nav.innerHTML='<div class="adventure-status" aria-live="off"></div><div class="adventure-buttons"><span class="adventure-seat-name" data-seat-name aria-live="polite">現在：運転</span><button type="button" data-crew-view aria-label="席を替える">席を替える</button><button type="button" data-fire aria-label="撃つ" hidden>撃つ</button><button type="button" data-rescue hidden>工房へ救援</button></div>';
  const seatTools=document.createElement('div');seatTools.className='adventure-seat-tools';
  seatTools.innerHTML='<button type="button" data-seat-assist title="画面をドラッグして上下左右に照準">照準：補助</button>';
  nav.append(seatTools);document.body.append(nav);
  const reticle=document.createElement('div');reticle.className='seat-reticle';reticle.hidden=true;
  reticle.setAttribute('aria-hidden','true');document.body.append(reticle);
  const turretFrame=document.createElement('div');
  turretFrame.className='turret-frame';turretFrame.hidden=true;turretFrame.setAttribute('aria-hidden','true');
  turretFrame.innerHTML='<i></i><i></i><i></i><i></i><span>旋回席</span>';
  document.body.append(turretFrame);
  const canvas=document.querySelector('#field-view'),assist=seatTools.querySelector('[data-seat-assist]');
  const lookout=watchArt(THREE,host);
  const watchUI=document.createElement('aside');watchUI.className='town-watch-ui';
  watchUI.innerHTML='<span data-town-watch role="status" aria-live="polite"></span>'+
    '<span class="town-outlaw" data-town-outlaw role="status" aria-live="polite" hidden></span>'+
    '<span class="town-defense" data-town-defense aria-hidden="true" hidden>'+
    '<b data-civ></b><b data-hunt></b><i data-defense-note></i></span>'+
    '<button type="button" data-town-seat>防衛席に乗る</button>';document.body.append(watchUI);
  const watchButton=watchUI.querySelector('button'),watchLabel=watchUI.querySelector('[data-town-watch]');
  const outlawLabel=watchUI.querySelector('[data-town-outlaw]');
  const defenseStrip=watchUI.querySelector('[data-town-defense]'),civRead=watchUI.querySelector('[data-civ]'),
    huntRead=watchUI.querySelector('[data-hunt]'),defenseNote=watchUI.querySelector('[data-defense-note]');
  // サビバに捨てられた車体の回収票。近づいた時だけ、明示的な一手として出る。
  // 回収済みでも閉じられるよう、常時有効な閉じるボタンと Esc を持つ。
  const salvageUI=document.createElement('aside');salvageUI.className='outlaw-salvage';salvageUI.hidden=true;
  salvageUI.innerHTML='<div class="outlaw-salvage-card" role="dialog" aria-modal="true" aria-label="遺棄車体の回収" tabindex="-1">'
    +'<div class="outlaw-salvage-head"><b data-outlaw-wreck></b>'
    +'<button type="button" class="outlaw-salvage-close" data-outlaw-close aria-label="回収票パネルを閉じる">閉じる</button></div>'
    +'<span data-outlaw-preview></span>'
    +'<button type="button" data-outlaw-claim>回収票を書く</button></div>';
  document.body.append(salvageUI);
  const salvageDialog=salvageUI.querySelector('.outlaw-salvage-card');
  const wreckRead=salvageUI.querySelector('[data-outlaw-wreck]'),wreckPreview=salvageUI.querySelector('[data-outlaw-preview]'),
    wreckButton=salvageUI.querySelector('[data-outlaw-claim]'),wreckClose=salvageUI.querySelector('[data-outlaw-close]');
  // 呼び出し位置（直前のフォーカス、無ければ走行画面）へ閉じた後に戻す。
  if(canvas&&!canvas.hasAttribute?.('tabindex'))canvas.tabIndex=-1;
  const salvagePanel=createSalvagePanel({doc:document,win:window,panel:salvageUI,dialog:salvageDialog,
    closeButton:wreckClose,fallbackFocus:canvas,onDismiss(){salvageClosedFor=wreckNear?.id??null;}});
  let wreckNear=null,wreckHint='',salvageClosedFor=null;
  // Outcome panel: one structured read of the pure rules, shown for both endings
  // and through recovery. Restored records render it without replaying the ending.
  const outcomeUI=document.createElement('aside');outcomeUI.className='town-defense-outcome';outcomeUI.hidden=true;
  outcomeUI.innerHTML='<div class="defense-outcome-head"><b data-defense-title></b><span data-defense-presence></span></div>'
    +'<p data-defense-note></p>'
    +'<div class="defense-outcome-stats"><span data-defense-stats></span><span data-defense-reward></span></div>'
    +'<div class="defense-outcome-bar" aria-hidden="true"><i></i></div>';
  document.body.append(outcomeUI);
  const outcomeTitle=outcomeUI.querySelector('[data-defense-title]'),outcomePresence=outcomeUI.querySelector('[data-defense-presence]'),
    outcomeNote=outcomeUI.querySelector('[data-defense-note]'),outcomeStats=outcomeUI.querySelector('[data-defense-stats]'),
    outcomeReward=outcomeUI.querySelector('[data-defense-reward]'),outcomeBar=outcomeUI.querySelector('.defense-outcome-bar i');
  let outcomeSig='';
  function renderOutcome(){
    const o=defenseOutcome(defense);
    if(!o||host.paused){outcomeUI.hidden=true;outcomeSig='';return;}
    const sig=[o.phase,o.resolved,o.presence,o.remaining,o.reward?'1':'0',o.interrupted?'1':'0'].join(':');
    outcomeUI.hidden=false;
    if(outcomeUI.dataset.outcome!==o.resolved)outcomeUI.dataset.outcome=o.resolved;
    if(outcomeUI.dataset.presence!==o.presence)outcomeUI.dataset.presence=o.presence;
    if(outcomeSig===sig)return;
    outcomeSig=sig;
    outcomeTitle.textContent=o.title;
    outcomePresence.textContent=o.presence==='present'?'防衛席で応戦':o.presence==='absent'?'不在':'記録';
    outcomeNote.textContent=o.note;
    outcomeStats.textContent='第'+o.raid+'襲撃　突破 '+o.wavesCleared+'/'+o.waves+'波　門 '+o.gate+'/'+o.gateMax+'　手当て 残り'+o.remaining+'秒';
    outcomeReward.textContent=o.reward?(o.claimed?'報酬 受取済み（鉄片'+o.reward.scrap+'・鉄殻'+o.reward.shell+'）':'報酬 鉄片'+o.reward.scrap+'・鉄殻'+o.reward.shell):'報酬なし';
    outcomeBar.style.width=(o.phase==='recovery'&&o.seconds>0
      ?Math.max(0,Math.min(1,1-o.remaining/o.seconds))*100:0)+'%';
  }
  seatTap(watchButton,()=>{if(host.toggleTownSeat())hold.reset();});
  let drag=null;
  const seatedAim=()=>state.crewView!=='drive'&&!state.tier&&(!state.disabled||state.townSeat)&&!host.paused;
  const startAim=e=>{
    if(!seatedAim()||drag||e.button!==0)return;
    e.preventDefault();
    const base=seatView(state,mainSeat(state.crewView),host.heightAt);
    const f=state.seatFocus;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,yaw:state.seatYaw??0,lastYaw:state.seatYaw??0,pitch:state.seatPitch??0,base,focus:f};
    canvas.setPointerCapture(e.pointerId);
  };
  const moveAim=e=>{
    if(e.pointerId!==drag?.id||!seatedAim())return;
    const x=e.clientX-drag.x,y=e.clientY-drag.y;
    if(!drag.moved&&Math.hypot(x,y)<6)return;
    // Keep a held look gesture continuous while forward follow rebases its local yaw.
    const shift=(state.seatYaw??0)-drag.lastYaw;
    drag.yaw+=Math.atan2(Math.sin(shift),Math.cos(shift));
    if(!drag.moved&&drag.focus&&!state.seatManual){
      const {base,focus}=drag,dx=focus.x-base.origin.x,dz=focus.z-base.origin.z;
      const yaw=Math.atan2(dx,-dz)-(state.townSeat?POST.heading:state.heading);
      drag.yaw=Math.atan2(Math.sin(yaw),Math.cos(yaw));
      drag.pitch+=Math.atan2(focus.y-base.origin.y,Math.hypot(dx,dz))-base.pitch;
    }
    drag.moved=true;state.seatManual=true;
    const {yaw,pitch}=seatDragAngles(drag.yaw,drag.pitch,x,y,state.crewView);
    drag.lastYaw=yaw;state.seatYaw=yaw;state.seatPitch=pitch;
  };
  const endAim=e=>{if(e.pointerId===drag?.id)drag=null;};
  canvas.addEventListener('pointerdown',startAim);canvas.addEventListener('pointermove',moveAim);
  for(const evt of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(evt,endAim);
  seatTap(assist,()=>{state.seatYaw=state.seatPitch=0;state.seatManual=false;drag=null;});
  const resetAimDrag=()=>{drag=null;};
  window.addEventListener('blur',resetAimDrag);
  window.addEventListener('orientationchange',resetAimDrag);
  const cameraButton=nav.querySelector('[data-crew-view]');
  const viewLabels={drive:'運転',main:'主砲',secondary:'副砲',turret:'旋回席'};
  function showView(){
    const label=viewLabels[state.crewView]??viewLabels.drive;
    const now='現在：'+label;
    if(seatName.textContent!==now)seatName.textContent=now;
    if(cameraButton.textContent!=='席を替える')cameraButton.textContent='席を替える';
    const cameraAria='席を替える（現在：'+label+'）';
    if(cameraButton.getAttribute('aria-label')!==cameraAria)cameraButton.setAttribute('aria-label',cameraAria);
    cameraButton.hidden=!!state.townSeat||!!state.tier||(state.evacuationMode!=null&&state.evacuationMode!=='vehicle');
    const action=currentShot(state,{atHome:latest?.atHome??!!state.atHome,blocked:!!bench||host.paused||salvagePanel.isOpen()});
    if(fireButton.hidden!==!action)fireButton.hidden=!action;
    if(fireButton.dataset.action!==(action??''))fireButton.dataset.action=action??'';
    if(action){
      const shotAria='撃つ（'+(action==='main'?'主砲':'副砲')+'）';
      if(fireButton.getAttribute('aria-label')!==shotAria)fireButton.setAttribute('aria-label',shotAria);
    }
  }
  let aimTip=false;
  cameraButton.addEventListener('click',()=>{
    drag=null;hold.reset();const view=host.cycleCrewView();showView();
    lastShotSeat=state.crewView;
    if(view!=='drive'&&!aimTip&&!host.paused){aimTip=true;host.toast('画面をなぞって照準。発射は「撃つ」。',2600);}
  });
  const hullRay=new THREE.Raycaster(),hullNdc=new THREE.Vector2();
  let hullTap=null;
  const hullPickReady=()=>state.crewView==='drive'&&!state.townSeat&&!state.tier&&
    !host.paused&&!host.autoDriving&&!state.disabled&&!bench&&!salvagePanel.isOpen()&&!document.hidden&&
    !(state.evacuationMode!=null&&state.evacuationMode!=='vehicle')&&!!art.car;
  const hullPickAt=(clientX,clientY)=>{
    if(!hullPickReady()||typeof canvas.getBoundingClientRect!=='function')return null;
    const rect=canvas.getBoundingClientRect();
    if(!(rect.width>0&&rect.height>0))return null;
    const x=((clientX-rect.left)/rect.width)*2-1,y=-((clientY-rect.top)/rect.height)*2+1;
    if(x<-1||x>1||y<-1||y>1)return null;
    hullNdc.set(x,y);hullRay.setFromCamera(hullNdc,host.camera);
    return hullPickCandidate(hullRay.intersectObject(art.car,true))?.part??null;
  };
  const hullAnyDown=e=>{if(hullTap&&e.pointerId!==hullTap.id)hullTap=null;};
  const hullDown=e=>{
    if(!e||e.button!==0||!hullPickReady())return;
    if(e.pointerType==='touch'&&!e.isPrimary){hullTap=null;return;}
    if(hullTap){hullTap=null;return;}
    const part=hullPickAt(e.clientX,e.clientY);
    if(part)hullTap={id:e.pointerId,x:e.clientX,y:e.clientY,part};
  };
  const hullMove=e=>{
    if(!hullTap||e.pointerId!==hullTap.id)return;
    if(Math.hypot(e.clientX-hullTap.x,e.clientY-hullTap.y)>14)hullTap=null;
  };
  const hullUp=e=>{
    if(!hullTap||e.pointerId!==hullTap.id)return;
    const tap=hullTap;hullTap=null;
    if(Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>14||!hullPickReady())return;
    if(hullPickAt(e.clientX,e.clientY)!==tap.part)return;
    drag=null;hold.reset();host.setCrewView(tap.part==='turret'?'main':'secondary');showView();lastShotSeat=state.crewView;
  };
  const hullCancel=e=>{if(e.pointerId===hullTap?.id)hullTap=null;};
  const resetHullTap=()=>{hullTap=null;};
  document.addEventListener('pointerdown',hullAnyDown,{capture:true});
  canvas.addEventListener('pointerdown',hullDown);
  canvas.addEventListener('pointermove',hullMove);
  canvas.addEventListener('pointerup',hullUp);
  canvas.addEventListener('pointercancel',hullCancel);
  canvas.addEventListener('lostpointercapture',hullCancel);
  window.addEventListener('pointerup',hullCancel);
  window.addEventListener('pointercancel',hullCancel);
  window.addEventListener('blur',resetHullTap);
  // A brief annotation attached to the real pickable surface. It is never
  // interactive and never substitutes for a seat target or the accessible fallback.
  const seatMarks=Object.fromEntries(['turret','hatch'].map(part=>{
    const mark=document.createElement('span');
    mark.className='hull-seat-mark';mark.dataset.part=part;mark.setAttribute('aria-hidden','true');
    mark.hidden=true;document.body.append(mark);return [part,mark];
  }));
  const markTargets={turret:art.car?.getObjectByName('arcade-cannon-mount'),
    hatch:art.car?.getObjectByName('PONCO・車載座席')};
  // Resolve the hatch using the model's named socket rather than a viewport guess.
  const markerVec=new THREE.Vector3(), markerBox=new THREE.Box3();
  let stationarySince=null,lastMark=0;
  const hideMarks=()=>{for(const mark of Object.values(seatMarks))mark.hidden=true;};
  host.on('render',()=>{
    const now=performance.now();
    if(!hullPickReady()||Math.abs(state.speed)>.06||hullTap||document.querySelector('.first-manual-drive')){
      stationarySince=null;hideMarks();return;
    }
    stationarySince??=now;
    const elapsed=now-stationarySince;
    if(elapsed<370||elapsed>3600){hideMarks();return;}
    if(now-lastMark<125)return;
    lastMark=now;
    const rect=canvas.getBoundingClientRect();
    for(const [part,mark] of Object.entries(seatMarks)){
      const target=markTargets[part];
      if(!target){mark.hidden=true;continue;}
      markerBox.setFromObject(target);
      if(markerBox.isEmpty())target.getWorldPosition(markerVec);else markerBox.getCenter(markerVec);
      markerVec.project(host.camera);
      const x=rect.left+(markerVec.x+1)*rect.width/2,y=rect.top+(1-markerVec.y)*rect.height/2;
      const offsets=[[0,0],[0,4],[4,0],[-4,0],[0,-4],[4,4],[-4,4],[0,-8],[8,0],[-8,0]];
      const found=offsets.find(([dx,dy])=>document.elementFromPoint(x+dx,y+dy)===canvas&&hullPickAt(x+dx,y+dy)===part);
      mark.hidden=!found;
      if(found){mark.style.left=(x+found[0])+'px';mark.style.top=(y+found[1])+'px';}
    }
  });
  const cameraTouches=new Map();
  cameraButton.addEventListener('pointerdown',e=>{
    hold.reset();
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
  const status=nav.querySelector('.adventure-status'),fireButton=nav.querySelector('[data-fire]'),seatName=nav.querySelector('[data-seat-name]');
  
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
  const shotNow=()=>currentShot(state,{atHome:latest?.atHome??!!state.atHome,blocked:!!bench||host.paused||salvagePanel.isOpen()});
  const shotNote=action=>action==='main'?mainShotNote({atHome:latest?.atHome??!!state.atHome,townSeat:state.townSeat}):null;
  // One answer for the single fire button and F: the current seat's action,
  // or its existing one-line note. Driving never gets a shot action or note.
  function readShot(){
    const action=shotNow();
    if(!action){
      const note=seatWeapon(state.crewView)==='main'&&!state.townSeat
        ?mainShotNote({atHome:latest?.atHome??!!state.atHome,townSeat:false}):null;
      if(note)tell(note);
      return null;
    }
    const note=shotNote(action);
    if(note){tell(note);return null;}
    return action;
  }
  let lastShotSeat=state.crewView,lastAutoDriving=!!host.autoDriving;
  const fireHeld=()=>hold.peek('main')||hold.peek('secondary')||hold.peek('special');
  function releaseShotIfStale(auto=!!host.autoDriving){
    const action=shotNow();
    const changed=lastShotSeat!==state.crewView||lastAutoDriving!==auto;
    const borrowed=fireHeld()&&(!action||!hold.peek(action));
    lastShotSeat=state.crewView;lastAutoDriving=auto;
    if(changed||borrowed)hold.reset();
  }
  const keyMap={KeyF:'fire',KeyG:'interact'};
  const releasePoncoInput=e=>{if(e.target?.closest?.('#ponco-intro-drive,[data-ponco-combat]'))hold.reset();};
  for(const kind of ['pointerdown','click'])document.addEventListener(kind,releasePoncoInput,true);
  const inputDown=e=>{
    if(!host.paused&&!bench&&!salvagePanel.isOpen()&&keyMap[e.code]&&!e.repeat){
      const k=keyMap[e.code];
      e.preventDefault();salvageSound.unlock();
      if(k==='interact'){hold.start(k,e.code);return;}
      const action=readShot();
      if(action)hold.start(action,e.code);
    }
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
  fireButton.hidden=true;
  fireButton.addEventListener('pointerdown',e=>{
    if(bench||host.paused)return;
    e.preventDefault();salvageSound.unlock();
    const action=readShot();
    if(!action)return;
    fireButton.setPointerCapture(e.pointerId);hold.start(action,e.pointerId);
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture']) fireButton.addEventListener(name,e=>hold.end(e.pointerId));
  fireButton.addEventListener('click',e=>{
    if(e.detail===0&&!bench&&!host.paused){
      salvageSound.unlock();
      const action=readShot();
      if(action){hold.start(action,'accessible');hold.end('accessible');}
    }
  });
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
  let defenseClaimClock=0;
  function settleDefenseReward(){
    let added=false;
    claimDefenseReward(defense,storage,award=>{
      const next=rememberDefenseCargo(profileSave,award);
      if(next===profileSave)return true; // The ledger confirmation can safely retry.
      if(!next||!saveProfile(next)){if(guard?.conflict)showConflict();return false;}
      profileSave=next;saveStatus(true);
      battle.cargo.scrap+=award.materials.scrap;battle.cargo.shell+=award.materials.shell;
      state.hasPickedParts=true;
      added=true;return true;
    });
    if(added)tell('北門を守り切った。町から鉄片と鉄殻を受け取った。',3400);
    return added;
  }
  // ── 救助者の受け入れ：工房へ戻った時だけ、乗せていた人数を記録する ──
  // 乗車中は仮記録。帰着を書き込む前には受け入れ数に足さない。
  // 失敗したら人数は荷台に残し、次の帰還でもう一度試す（二重計上しない）。
  function settleRescueArrival(){
    const carried=Math.trunc(Number(state.rescuePassenger)||0);
    if(carried<=0)return 0;
    const added=finishRescue(storage,state.rescueTicket,profileSave.returns??0);
    if(!added.ok){tell(added.reason+' 救助者は荷台のまま。',4200);return 0;}
    state.rescuePassenger=0;state.rescueTicket=null;
    state.rescueAvailable=added.total<MAX_RESCUED;
    if(added.duplicate)return 0; // a retry of an already accepted ticket is not another arrival
    tell('救助者 '+added.arrival.count+'人 を地下街へ受け入れた（合計 '+added.total+'人）。',3400);
    push('rescue_arrived');
    return added.arrival.count;
  }
  // ── 無法者の遺棄車体：積み場で回収票を書き、工房で一度だけ受け取る ──
  // 防衛の段階・門・報酬・保存には触れない。町の鉄片・鉄殻と同じ作業場の
  // receiveLoot 経路だけを使う。
  const materialLine=materials=>Object.entries(materials??{}).filter(([,n])=>n>0)
    .map(([id,n])=>(garage.MATERIALS[id]??id)+' '+n).join('、');
  function salvageNearby(){
    let best=null,closest=14;
    for(const wreck of outlawWrecks){
      const d=Math.hypot(wreck.x-state.x,wreck.z-state.z);
      if(d<=closest){closest=d;best=wreck;}
    }
    return best;
  }
  function splitCargo(cargo){
    const out={};for(const [id,n] of Object.entries(cargo??{}))if(n>0)out[id]=n;return out;
  }
  function salvageView(){
    wreckNear=bench||host.paused?null:salvageNearby();
    if(!wreckNear){salvageClosedFor=null;salvagePanel.close();return;}
    if(salvageClosedFor&&salvageClosedFor!==wreckNear.id)salvageClosedFor=null;
    // 一度閉じた車体は、離れるまで再表示しない。進行や保存は変えない。
    if(salvageClosedFor===wreckNear.id){salvagePanel.close();return;}
    if(isWreckClaimed(wreckNear.id,profileSave,readClaims(storage))){
      wreckNear=null;salvagePanel.close();return;
    }
    const preview=inspectWreck({id:wreckNear.id,condition:wreckNear.condition,
      cargo:splitCargo(wreckNear.cargo),parts:wreckNear.parts});
    if(!preview.ok){salvagePanel.close();return;}
    const recovered=preview.outcome==='recover';
    const name=wreckLabel(wreckNear);
    const rewardText=materialLine(preview.materials)+(preview.chassis?'　車台 '+((garage.CHASSIS[preview.chassis]?.label)??preview.chassis):'');
    wreckHint=name+'　'+(recovered?'回収できる車台がある。':'車台は無理だ。鉄片として剥がす。');
    wreckButton.textContent=recovered?'回収票を書く（車台と積荷）':'剥がして鉄片にする';
    wreckPreview.textContent='工房で受け取る：'+rewardText;
    if(wreckRead.textContent!==wreckHint)wreckRead.textContent=wreckHint;
    salvagePanel.show();
  }
  function writeWreckClaim(){
    if(!wreckNear)return;
    const opened=openClaim(storage,{id:wreckNear.id,condition:wreckNear.condition,
      cargo:splitCargo(wreckNear.cargo),parts:wreckNear.parts},profileSave);
    if(!opened.ok){tell(opened.reason??'回収票を保存できない。',3200);return;}
    // またいで保存された古い表示や連打でも、同じ票の案内は繰り返さない。
    if(opened.paid||!opened.stored){salvageView();return;}
    const reward=claimReward(opened.claim);
    tell('回収票を書いた。工房で受け取る：'+materialLine(reward?.materials)
      +(reward?.chassis?'　車台 '+((garage.CHASSIS[reward.chassis]?.label)??reward.chassis):''),3600);
    salvageClock=0;salvageView();
  }
  // 工房の入口で一度だけ精算する。settleClaims が既存の作業場へ保存まで済ませる。
  function settleOutlawSalvage(){
    if(!storage||conflictNow())return;
    const before=readClaims(storage);
    const settled=returnClaims(storage,profileSave);
    if(!settled.ok)return;
    if(settled.workshop!==profileSave){profileSave=settled.workshop;refreshRide(true);}
    if(!settled.delivered.length)return;
    const totals={};let chassis=null;
    for(const id of settled.delivered){
      const claim=before.claims[id];if(!claim)continue;
      const reward=claimReward(claim);if(!reward)continue;
      for(const [k,n] of Object.entries(reward.materials))totals[k]=(totals[k]??0)+n;
      if(reward.chassis)chassis=reward.chassis;
    }
    tell('遺棄車体の回収票を受け取った：'+materialLine(totals)
      +(chassis?'　車台 '+((garage.CHASSIS[chassis]?.label)??chassis):''),4200);
    push('outlaw_salvage_paid',{materials:totals,chassis});
  }
  // ── ミナト回収の試作入口（非公開） ──
  // 受信は本編所有の専用台帳へ検証ずみの受領票を1件置くだけ。本編セーブは書かない。
  // 確定時だけ公式保存 saveProfile と公式 receiveLoot を使い、鉄殻1個を納品する。
  // 装甲の製作・装着は workbench の正規経路（forge/equip）に任せ、ここでは作らない。
  function minatoLedger(){return minato.readMinatoIntake(storage);}
  function offerMinatoEvidence(evidence){
    if(!storage||conflictNow())return {ok:false,reason:'storage-unavailable',accepted:false,paid:false,duplicate:false};
    return minato.acceptMinatoEvidence(storage,profileSave,evidence,{check:()=>!conflictNow()});
  }
  function pendingMinatoClaims(){
    return minato.minatoPendingClaims(minatoLedger(),profileSave);
  }
  function confirmMinatoReceipt(collectionId){
    if(!storage||conflictNow())return {ok:false,reason:'storage-unavailable',duplicate:false};
    const planned=minato.planMinatoConfirm(profileSave,minatoLedger(),{collectionId,confirmed:true});
    if(!planned.ok)return planned;
    if(planned.duplicate){
      minato.writeMinatoIntake(storage,planned.ledger);
      return planned;
    }
    if(!saveProfile(planned.workshop))return {ok:false,reason:'save-failed',workshop:profileSave,duplicate:false};
    profileSave=planned.workshop;refreshRide();saveStatus(true);
    minato.writeMinatoIntake(storage,planned.ledger);
    tell('ミナトの回収票を受け取った：'+materialLine(planned.packet.materials)+'。装甲にするには工房で仕上げて装着する。',4200);
    push('minato_receipt_received',{id:planned.receiptId,materials:planned.packet.materials});
    return {...planned,saved:true};
  }
  wreckButton.addEventListener('click',()=>{if(!bench&&!host.paused)writeWreckClaim();});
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
  const rescuedOnReload=rescueLedger.pending?.count??0;
  if(recoveryNote||resumedResin||resumedPile||rescuedOnReload)Promise.resolve(host.ready).then(()=>{
    if(conflictNow()){showConflict();return;}
    tell(recoveryNote+(resumedResin?(recoveryNote?'モクから工房へ。':'積み荷を復元。モクの停車位置から、街道を走って工房へ。'):'')+
      (resumedPile?'鉄片を積んだ状態で再開。積み場から工房へ。':'')+
      (rescuedOnReload?`救助者${rescuedOnReload}人が乗っています。工房へ送り届けよう。`:''),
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
  function addReceipt(id,materials={},chassis=null,uniqueId=null,keepMixedGrade=false,roadIds=[],defensePending=false,encounterPending=false){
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
    const tracked=roadIds.length>0||defensePending||encounterPending;
    if(tracked){
      next=roadCarry.removeReturnedRoadCargo(next,roadIds);
      if(defensePending)next=depositDefenseCargo(next);
      if(encounterPending)next=roadCarry.depositEncounterCargo(next);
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
  // ギルドの賞金掲示板。町のギルド区画から開く唯一の入口で、ゲーム日は
  // 工房へ降ろした回数（プロフィールの returns）をそのまま使う。
  const guildBoard=mountGuildBoard(host,{storage,getDay:()=>profileSave.returns??0,toast:text=>tell(text)});
  host.guildBoard=guildBoard;
  // 確認用の直接入口。町のギルド区画を歩かずに同じ掲示板を開くだけで、
  // ゲーム日・受注・支払いの規則は町から開いた時と同一。
  if(/[?&]dev-guild=1(&|$)/.test(raidSearch))Promise.resolve(host.ready).then(()=>guildBoard.open());
  const refuge=host.refugeVisit=createRefugeVisit(host,()=>{hold.reset();openBench();},
    {storage,getRig:()=>({chassis:current.chassis,armor:current.armor}),onGuild:opts=>guildBoard.open(opts),
      // 居住拡張区の段階は、保存済みの受け入れ人数だけを見る。
      getRescued:()=>rescuedCount(readArrivals(storage))});
  function closeBench(next=profileSave){
    const saved=apply(next);
    // Destroy restores the opener's focus. Its controls must be reachable first.
    const hud=document.querySelector('#field-hud');if(hud)hud.inert=false;
    nav.hidden=false;bench?.destroy();bench=null;holder.hidden=true;
    if(state.atHome&&state.stage==='home'&&!state.destination){
      state.stage='outbound';state.turnTarget=0;state.speed=0;state.drift=0;state.hold=null;
    }
    document.querySelector('#field-message').hidden=true;
    host.setPaused?.(false);refuge.closeWorkshop();hold.reset();push('workshop_closed');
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
    // 遺棄車体の回収票は、工房に入ったこの一度だけ精算する。
    settleOutlawSalvage();
    const returnSummary=conflictNow()?null:pendingReturnSummary;
    pendingReturnSummary=null; // One garage visit per new, saved unload; reload never revives it.
    bench=mountWorkshop(holder,{state:profileSave,returnToHall:refuge.active,newChassis:freshChassis,returnSummary,onBeat:salvageSound.beat,storageWarning:!lastSaveOK,backupWarning:()=>backupStale?backupMessage:"",
      getStorageConflict:()=>conflictNow()?conflictNote:'',
      minatoPending:()=>pendingMinatoClaims(),minatoConfirm:id=>confirmMinatoReceipt(id),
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
        if(use.looseScrap)next=roadCarry.spendPile(next,kit,profileSave,use.looseScrap);
        next=spendDefenseCargo(next,kit,profileSave,battle.cargo,use.battle);
        next=roadCarry.spendEncounterCargo(next,kit,profileSave,battle.cargo,use.battle,remainingDefenseCargo(profileSave,kit));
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
  const salvageMeet=createSalvageMeet(storage);
  const rivalMeet=createRivalMeet(storage);
  const asaseTalk=createAsaseTraceTalk(),disposeAsase=mountAsaseWaterline(host);
  const salvageCaption=document.createElement('div');
  salvageCaption.className='road-dialogue';salvageCaption.hidden=true;
  salvageCaption.setAttribute('aria-live','polite');salvageCaption.setAttribute('aria-atomic','true');
  const salvageSpeaker=document.createElement('strong'),salvageWords=document.createElement('span');
  salvageCaption.append(salvageSpeaker,salvageWords);
  document.querySelector('#field-hud').append(salvageCaption);
  let lastSalvageLine=null;
  const showSalvageTalk=(line,asase=false)=>{
    if(lastSalvageLine===line)return;
    lastSalvageLine=line;
    salvageCaption.classList.toggle('asase-trace-caption',asase);
    if(line){
      // Fill the live region before revealing it so each line is announced once.
      salvageSpeaker.textContent=line.speaker;salvageWords.textContent=line.text;
      salvageCaption.hidden=false;
    }else{
      salvageCaption.hidden=true;
      salvageSpeaker.textContent='';salvageWords.textContent='';
    }
  };
  const stopSalvageTalk=()=>{salvageMeet.leave();asaseTalk.leave();showSalvageTalk(null);};
  document.addEventListener('visibilitychange',stopSalvageTalk);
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
    if(e.type==='return'||e.type==='arrive'||e.type==='workshop'||e.type==='fast-travel')
      defense.grace=Math.max(defense.grace,12);
    if(e.type==='railCrush')salvageSound.crunch();
    if(e.type==='propCrush')salvageSound.breakProp(e.kind==='wood'||e.kind==='tree'?'wood':'metal');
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
    if(e.type==='rescue'&&e.count>0){
      // 乗せただけ。受け入れは工房へ戻った時（settleRescueArrival）。
      const boarded=boardRescue(storage,{site:e.marker.id,count:e.count,day:profileSave.returns??0});
      if(!boarded.ok){
        state.rescuePassenger=0;state.rescueTicket=null;
        tell('乗車記録を保存できません。救助者は廃ガレージで待機します。',4200);return;
      }
      state.rescuePassenger=boarded.ticket.count;state.rescueTicket=boarded.ticket.id;
      push('rescue_pickup');
      salvageSound.pull();
      tell('救助者 '+state.rescuePassenger+'人 を荷台に乗せた。地下街へ戻ると受け入れる。',3400);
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
      const roadIds=e.type==='return'?roadCarry.roadCargoReturned(profileSave,kit,e.goods,e.cargo):[];
      // 救助者は「工房へ戻った」この一度だけ数える。運搬中は数えない。
      settleRescueArrival();
      const mendingPartner=evac.robot.status==='carried';
      const repairing=evac.mode!=='vehicle';
      // Keep battle and loose cargo until an atomic persisted return has succeeded.
      const reserve=remainingDefenseCargo(profileSave,kit),reservedDefense=reserve.scrap||reserve.shell;
      const reservedEncounter=roadCarry.hasEncounterCargo(profileSave);
      const parkedCargo=(reservedDefense||reservedEncounter)?hunt.peekReturnCargo(battle,player()):null;
      const defensePending=!!(parkedCargo&&reservedDefense);
      const encounterPending=!!(parkedCargo&&reservedEncounter);
      const trackedReturn=roadIds.length>0||defensePending||encounterPending;
      const loot=parkedCargo??(roadIds.length?{...battle.cargo}:(hunt.returnCargo(battle,player())??{}));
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
      const accepted=addReceipt('return-'+(++stepCount),materials,ruinTaken?'skiff':null,excavationBatchId(foundDig,foundSalt,sluiceScrap>0,dryCoil>0),legacyGrade,roadIds,defensePending,encounterPending);
      // If every ordinary drop went into a field recipe, dock without a phantom
      // delivery, but release the checkpoint on a successful write all the same.
      let clearedEmpty=false;
      if(encounterPending&&!accepted&&!defensePending&&!roadIds.length&&!ruinTaken&&!Object.values(materials).some(n=>n>0)){
        const empty=roadCarry.depositEncounterCargo({...profileSave,revision:profileSave.revision+1});
        if(saveProfile(empty)){profileSave=empty;saveStatus(true);clearedEmpty=true;}
      }
      if(trackedReturn&&!accepted&&!clearedEmpty){
        e.deferDelivery=true;
        if(guard?.conflict)showConflict();
        else tell('納品を保存できません。積み荷はそのまま。「納品して工房へ」で再試行。',4400);
        return;
      }
      if(trackedReturn)hunt.returnCargo(battle,player());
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
        if(trackedReturn)state.hasPickedParts=Object.values(battle.cargo).some(n=>n>0)||Object.values(state.digCargo).some(n=>n>0);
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
      if(e.type==='workshop'){hold.reset();refuge.enter();}
    }
  }
  host.on('event',onField);
  let pickupRetry=0;
  function saveEncounterPickup(drop,pose){
      const next=roadCarry.rememberEncounterCargo(profileSave,drop,pose);
      if(next===profileSave)return true;
      if(!next)return false;
      const now=performance.now();
      if(now<pickupRetry)return false;
      if(!saveProfile(next)){
        pickupRetry=now+1000;
        if(guard?.conflict)showConflict();
        else tell('回収を保存できません。素材は地面に残っています。',1800);
        return false;
      }
      pickupRetry=0;profileSave=next;saveStatus(true);return true;
  }
  const rubbleCargo=Object.freeze({
    available:()=>roadCarry.rubbleSalvageAvailable(profileSave),
    collect(){
      if(!host.paused||!roadCarry.rubbleSalvageAvailable(profileSave))return false;
      const drop=rubbleSalvageDrop();
      if(!saveEncounterPickup(drop,player()))return false;
      for(const [key,count] of Object.entries(drop.materials))battle.cargo[key]+=count;
      state.hasPickedParts=true;
      return true;
    },
  });
  const hooks={
    rememberLoot:saveEncounterPickup,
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
      const outlawActor=m.id.startsWith('outlaw:');
      if(!group&&(art.scuttler||art.skipper)&&m.visible!==false){
        const design=outlawActor?(art.outlaw??art.skipper):m.kind==='limpet'?art.limpet:m.kind==='skipper'?(art.skipper??art.scuttler):(art.scuttler??art.skipper);
        group=[...skins.values()].includes(design)?design.clone(true):design;
        skins.set(m.id,group);scene.add(group);
      }
      if(group){
        group.visible=m.visible!==false&&m.hp>0;
        // A springback's shadow follows its footprint, not the height of its airborne body.
        const airborne=!outlawActor&&m.kind==='skipper';
        const y=host.heightAt(m.x,m.z);
        group.position.set(m.x,y+(airborne?0:(m.lift??0)),m.z);
        if(airborne)moveSpringback(group,m,state.time??0);
        else if(outlawActor)moveOutlawHunter(group,m,state.time??0);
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
      const driveView=state.crewView==='drive';
      const gunView=!driveView&&!state.tier;
      ring.visible=driveView?false:!gunView&&!data.atHome&&!data.disabled&&(data.focus!=null||hold.peek('main'));
      groundRing.visible=gunView&&state.crewView==='secondary'&&!data.atHome&&!data.disabled;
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
    rescue.hidden=evac.mode!=='down';
    state.evacuationMode=evac.mode;state.disabled=data.disabled;
    state.partnerRecoverable=canRecoverPartner(evac,player());
    state.evacuationSnapshot=data.evacuation;
    state.hasPickedParts=Object.values(data.cargo??{}).some(n=>n>0)||Object.values(state.digCargo??{}).some(n=>n>0);
  }
  host.on('step',({dt,travelFrom})=>{
    if(bench)return;
    releaseShotIfStale();
    const px=state.x,pz=state.z;
    const input=hold.sample();
    // Ask the existing encounter rules to collect; they alone validate line of sight,
    // distance, breakdown and each one-time claim. Driving inputs are untouched.
    // A drop created this tick can already be inside the moving pickup radius.
    if(battle.drops.length||input.main)input.interact=true;
    // Keep the starter and story gates current without a storage read every frame.
    raidCtxClock+=dt;
    if(raidCtxClock>=1){raidCtxClock=0;raidStoryCache=raidStoryEligible(raidSearch,storage);}
    setRaidContext(defense,{starter:raidStarter(),storyEligible:raidStoryCache});
    latest=hunt.tick(battle,dt,{...player(),travelFrom},input,hooks);
    // 無法者の一団は tick の後にだけ進める。撃たれた分はHP差分で拾うので、
    // 既存の戦闘イベントを取り合わない。
    const outlawNow=outlaws.step(dt,{inTown:Math.hypot(state.x,state.z)<43,pause:!!host.paused});
    for(const e of outlawNow.events){
      if(e.type==='outlaw-warning')tell(e.line??OUTLAW_RADIO,3600);
      else if(e.type==='outlaw-routed'){
        tell('無法者は退いた。'+(e.how==='patience'?'誰も倒していない。':''),3000);
        // 本物の退散だけを受注済みの実戦連携契約への証拠として残す（通過は記録しない）。
        if(storage&&!conflictNow())recordOutlawRout(storage,{how:e.how,hits:e.hits,band:outlawNow.band,day:profileSave.returns??0});
      }
      else if(e.type==='outlaw-passed')tell('止めきれず、無法者が北の道を抜けた。',3200);
      if(['outlaw-warning','outlaw-routed','outlaw-passed'].includes(e.type))push(e.type);
    }
    // 設えの損傷は門の残量から、修理は町の時間で進む。プレイヤーの在席は不要。
    const repairEvents=stepTownRepairs(repairs,defense,dt);
    let repairedSites=0;
    for(const e of repairEvents){
      if(e.type==='repair-damaged')tell('北門の設えが損傷した。',2500);
      if(e.type==='repair-complete')repairedSites++;
    }
    if(repairEvents.length)saveRepairs(true);
    else saveRepairs();
    if(repairedSites)tell(repairedSites>1?'町の住人が設えを直し終えた。灯りと手すりが戻った。':'町の住人が設えを直し終えた。',3000);
    const sig=defenseSigOf();
    if(sig!==defenseSig){defenseSig=sig;writeDefense(storage,defense);defenseSaveClock=0;}
    // Keep the remaining recovery seconds close to the save so a reload resumes it.
    if(defense.phase==='recovery'){
      defenseSaveClock+=dt;
      if(defenseSaveClock>=1){defenseSaveClock=0;writeDefense(storage,defense);}
    }else defenseSaveClock=0;
    if(storage&&!defense.forced&&!defense.rewarded&&defense.resolved==='repelled'&&defense.presence!=='absent'){
      defenseClaimClock+=dt;
      if(defenseClaimClock>=1){defenseClaimClock=0;settleDefenseReward();}
    }else defenseClaimClock=0;
    if(!latest)return; if(evac.mode==='down')state.speed=0;
    const target=latest.focus;
    state.seatFocus=target?{x:target.x,z:target.z,y:host.heightAt(target.x,target.z)+target.lift+hunt.CATALOG[target.kind].eye}:null;
    let picked=null;
    for(const e of latest.events??[]){
      if(e.type.startsWith('watch-'))lookout.event(e);
      if(e.type==='defense-alarm')lookout.event({type:'watch-warning'});
      if(e.type==='defense-alarm'){
        // 新しい警報で、完全に復旧した町だけを次の損傷へ備え直す。
        beginRepairRaid(repairs,{raid:defense.seed,cycle:repairs.cycle+1});saveRepairs(true);
      }
      if(e.type==='defense-repelled'){
        defenseClaimClock=0;
        if(!settleDefenseReward()){
          if(defense.presence==='absent')tell('戻ると、町が独力で北門を守り切っていた。',3400);
          else tell('北門を守り切った。町に静けさが戻る。',3000);
        }
        writeDefense(storage,defense);
      }
      if(e.type==='defense-fallback'){
        tell(defense.presence==='absent'
          ?'町を離れている間に北門を破られた。戻ると町が門を立て直していた。'
          :'北門を破られた。町はいったん退いて体勢を立て直す。',3400);
        writeDefense(storage,defense);
      }
      if(e.type==='defense-recovery'||e.type==='defense-quiet')writeDefense(storage,defense);
      if(e.type==='pulse'&&input.main&&current.playerMain&&!state.townSeat)
        pendingMainPractice=Math.min(MAX_MAIN_PRACTICE,pendingMainPractice+1);
      push(e.type);
      // Secondary shots are silent and fire from the same seat-view origin as
      // the main gun. Only the small muzzle puff is shown; no sound or impact
      // cue is borrowed from the main cannon.
      if(e.type==='secondary_fx'){
        const {origin,yaw,pitch}=e.aim??{origin:{x:px,y:state.y+2.3,z:pz},yaw:state.heading,pitch:0};
        const off=1.1;
        ink.puff({x:origin.x+Math.sin(yaw)*Math.cos(pitch)*off,
          y:origin.y+Math.sin(pitch)*off,
          z:origin.z-Math.cos(yaw)*Math.cos(pitch)*off});
      }
      if(e.type==='main_fx'){
        const t=e.target;
        const {origin,yaw,pitch}=e.aim??{origin:{x:px,y:state.y+2.3,z:pz},yaw:state.heading,pitch:0};
        const to=t?{x:t.x,y:host.heightAt(t.x,t.z)+t.lift+t.eye,z:t.z}:null;
        const startYaw=t?Math.atan2(t.x-origin.x,origin.z-t.z):yaw;
        const startPitch=t?Math.atan2(to.y-origin.y,Math.hypot(t.x-origin.x,t.z-origin.z)):pitch;
        const offset=e.aim?1.25:1.8;
        const from={x:origin.x+Math.sin(startYaw)*Math.cos(startPitch)*offset,
          y:origin.y+Math.sin(startPitch)*offset-(e.aim ? .32 : 0),z:origin.z-Math.cos(startYaw)*Math.cos(startPitch)*offset};
        // Use the authored visual socket when following the cart. Seat view has
        // a close-up of the same barrel mesh. Neither socket is used for hit tests.
        if(!e.aim&&muzzle){muzzle.getWorldPosition(muzzlePoint);Object.assign(from,{x:muzzlePoint.x,y:muzzlePoint.y,z:muzzlePoint.z});}
        const {end,landed}=resolveCannonEnd({origin,yaw,pitch},to,host);
        salvageSound.fire();
        const track=t?()=>{const m=battle.enemies.find(v=>v.id===t.id&&v.hp>0);
          return m?{x:m.x,y:host.heightAt(m.x,m.z)+m.lift+t.eye,z:m.z}:null;}:null;
        const duration=.28+Math.min(.15,Math.hypot(end.x-from.x,end.z-from.z)*.006);
        ink.launch(from,end,duration,track);
        const arrival={effect:null};
        if(t)arrivingShots.set(t.id,arrival);
        shotArt.fire({from,to:end,duration,track,impact:landed?at=>{
          ink.hit(at,!!t);salvageSound.impact(!!t);
          if(t&&arrivingShots.get(t.id)===arrival)arrivingShots.delete(t.id);
          arrival.effect?.();
        }:null});
      }
      if(e.type==='tank_impact'){
        state.speed*=e.retain;
        state.railJolt=Math.max(state.railJolt??0,e.crushed?.19:.11);
        salvageSound.crunch('monster');
      }
      if(e.type==='drop'||e.type==='ram_shatter'){
        const m=battle.enemies.find(o=>o.id===e.enemyId);
        const drop=latest.drops.find(d=>d.id===e.id)??(m&&{id:e.id,x:m.x,z:m.z,materials:e.materials,visible:true});
        if(drop)salvage.spawned(drop);
        if(m?.size==='small'){
          const impact=e.driveImpact??(e.type==='ram_shatter'?e:null);
          const burst=()=>{linger.delete(m.id);const skin=skins.get(m.id);if(skin)skin.visible=false;
            if(debris.burst(m,impact?.dx??m.x-px,impact?.dz??m.z-pz,!!impact))push('small_shatter',{id:m.id});};
          const arrival=arrivingShots.get(m.id);
          if(arrival&&!impact){linger.add(m.id);arrival.effect=burst;}
          else burst();
        }

      }
      if(['dazed','special'].includes(e.type)&&latest.circle){
        const {x,z,r}=latest.circle;
        cueLife=.34;
        cueSize=r*(e.type==='special'?1.22:.69);
        cue.position.set(x,host.heightAt(x,z)+.24,z);
        cueMaterial.color.set(e.type==='special'?0x9dd1dc:0xb8a8e6);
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
    if(!host.paused){
      shotArt.update(dt);
      const guide=shotNow()==='main'
        ?resolveCannonEnd(seatView(state,true,host.heightAt),state.seatFocus,host):null;
      ink.update(dt,guide);
      debris.update(dt);salvage.update(dt,state);
    }
    releaseShotIfStale();
    showView();
    const insidePost=!!state.townSeat,local=Math.hypot(state.x,state.z)<43;
    const postAvailable=canBoard(state);
    const hud=defenseHud(defense);
    const phase=hud?hud.phase:battle.watch.phase;
    const quiet=phase==='quiet';
    // 無法者の一団は北門の怪物襲撃とは別の行に出す。混ぜない。
    const ov=outlaws.view(),outlawLive=ov.phase!=='quiet';
    const salvageAvailable=!host.paused&&!bench&&!refuge.active&&!document.hidden&&
      !state.tier&&!state.thermal&&!state.atHome&&!insidePost&&evac.mode==='vehicle'&&evac.robot.status==='seated';
    const talkQuiet=quiet&&!outlawLive&&!latest?.focus&&fieldMessage.hidden&&
      !battle.enemies.some(e=>e.hp>0&&(e.x-state.x)**2+(e.z-state.z)**2<14**2);
    const salvageLine=salvageMeet.step(state,Math.min(.15,dt),salvageAvailable,salvageAvailable&&talkQuiet);
    // The rival yields the same caption slot to the stockyard conversation and to any live notice.
    const rivalAvailable=!host.paused&&!bench&&!refuge.active&&!document.hidden&&
      !state.tier&&!state.thermal&&!insidePost&&evac.mode==='vehicle'&&evac.robot.status==='seated'&&!salvageMeet.active;
    const rivalLine=rivalMeet.step(state,Math.min(.15,dt),rivalAvailable,rivalAvailable&&talkQuiet&&!salvageLine);
    const asaseLine=asaseTalk.step(state,dt,{
      available:salvageAvailable&&state.crewView==='drive'&&!state.disabled&&!fireHeld()&&!salvagePanel.isOpen(),
      quiet:talkQuiet&&!salvageMeet.active&&!rivalMeet.active&&!salvageLine&&!rivalLine,
    });
    if(asaseLine)showSalvageTalk(asaseLine,true);
    else showSalvageTalk(salvageLine??rivalLine??null);
    const outlawText=ov.phase==='radio'?OUTLAW_ICON.mark+' 無法者 '+ov.band+'　無線警報　残り'+Math.max(0,Math.ceil(ov.radioLeft))+'s'
      :ov.phase==='raid'?OUTLAW_ICON.mark+' 無法者 '+ov.standing+'/'+ov.band+'　気勢 '+Math.round(ov.nerve)+'　突破 '+Math.max(0,Math.ceil(ov.pressMax-ov.press))+'s'+(ov.hesitate>0?'　停止中':'')
      :ov.phase==='routed'?OUTLAW_ICON.mark+' 無法者 退散'
      :ov.phase==='passed'?OUTLAW_ICON.mark+' 無法者 通過':'';
    const labelText=hud?({
      quiet:'',alarm:RAID_CUE_TEXT[hud.cue]??'警鐘！ 北の道に鉄の群れ',
      wave:'北門 防衛中　第'+hud.raid+'襲撃　第'+hud.wave+'/'+hud.waves+'波　門 '+hud.gate,
      repelled:'撃退！ 第'+hud.raid+'襲撃を退けた',
      fallback:'北門を破られた。町は退いて体勢を立て直す',
      recovery:'北門の手当て中　残り'+Math.max(0,Math.ceil(defense.wait))+'秒'}[phase]??''):'';
    watchUI.hidden=host.paused||(!insidePost&&!postAvailable&&(!local||(quiet&&!outlawLive)));
    watchButton.hidden=!insidePost&&!postAvailable;
    if(outlawLabel.textContent!==outlawText)outlawLabel.textContent=outlawText;
    outlawLabel.hidden=!outlawText;
    salvageClock+=dt;if(salvageClock>=.35){salvageClock=0;salvageView();}
    const mountText=insidePost?'防衛席から降りる':'防衛席に乗る';if(watchButton.textContent!==mountText)watchButton.textContent=mountText;
    if(watchButton.getAttribute('aria-pressed')!==String(insidePost))watchButton.setAttribute('aria-pressed',String(insidePost));
    if(watchLabel.dataset.phase!==phase)watchLabel.dataset.phase=phase;
    const notice=labelText||(insidePost?'北門　異常なし':'');watchLabel.hidden=!notice;if(watchLabel.textContent!==notice)watchLabel.textContent=notice;
    document.body.classList.toggle('at-town-post',insidePost);
    // 住人とハンターの抽象行動：北門防衛の段階が変わった時だけ追従し、絵作りだけを進める。
    // 敵・HP・報酬・保存の権限は town-defense.js のまま（二重タイマー・二重報酬を作らない）。
    if(!host.paused){
      const map={quiet:'quiet',alarm:'alarm',wave:'active',repelled:'repelled',fallback:'fallback',recovery:'recovery'}[phase];
      if(map&&map!==citizenPhase){citizenPhase=map;setCitizenPhase(citizens,map);}
      stepCitizenDefense(citizens,dt);
      const cv=citizenView(citizens),show=cv.phase!=='quiet';
      if(defenseStrip.hidden===show)defenseStrip.hidden=!show;
      if(show){
        const civ=CITIZEN_ROLES.resident.mark+' 住民 '+cv.counts.civilians+(cv.counts.inTransit?'（移動 '+cv.counts.inTransit+'）':''),
          hunt=CITIZEN_ROLES.hunter.mark+' ハンター '+cv.counts.hunters,
          note=cv.autoReturn.state==='waiting'?'自動復帰 '+Math.ceil(cv.autoReturn.remaining)+'s':cv.autoReturn.state==='returning'?'戻り中':'';
        if(civRead.textContent!==civ)civRead.textContent=civ;
        if(huntRead.textContent!==hunt)huntRead.textContent=hunt;
        if(defenseNote.textContent!==note)defenseNote.textContent=note;
        if(defenseStrip.dataset.phase!==cv.phase)defenseStrip.dataset.phase=cv.phase;
      }
    }
    lookout.update(dt,{phase:phase==='alarm'?'warning':phase==='wave'?'raid':'clear'},state);
    renderOutcome();
    repairArt.update(repairs,state.time??0,host.camera);
    const gunView=state.crewView!=='drive'&&!state.tier&&(!latest?.disabled||insidePost);
    const target=latest?.focus;
    const active=seatedAim(),label=state.seatManual?'補助に戻す':'照準：補助';
    const turret=active&&turretSeat(state.crewView);
    if(assist.hidden!==!active)assist.hidden=!active;
    // The PONCO control can be used from the driver's seat too, so keep the
    // shared tool row visible while its own button is offered there.
    const poncoControl=seatTools.querySelector('[data-ponco-combat]');
    seatTools.hidden=!(active||(poncoControl&&!poncoControl.hidden));
    turretFrame.hidden=!turret;reticle.hidden=!active||mainSeat(state.crewView)||!state.seatManual;
    document.body.classList.toggle('seat-aiming',active);
    if(!active)drag=null;
    if(assist.textContent!==label)assist.textContent=label;
    focusMark.visible=Boolean(gunView&&target&&!mainSeat(state.crewView));
    if(focusMark.visible){
      focusMark.position.set(target.x,host.heightAt(target.x,target.z)+target.lift+hunt.CATALOG[target.kind].eye,target.z);
      focusMark.quaternion.copy(host.camera.quaternion);
      focusMark.scale.setScalar(target.size==='small'?.83:target.size==='medium'?1.5:2.6);
    }
    if(cueLife>0){
      cueLife=Math.max(0,cueLife-dt);const t=1-Math.min(1,cueLife/.34);
      cue.visible=cueLife>0;cueMaterial.opacity=(1-t)*.59;
      cue.scale.setScalar(cueSize*(.55+t*.82));
    }
    evacArt.update(evac,state);
    const gaugeView=rearGauge&&host.camera?rearGaugeCameraView(rearGauge,host.camera):null;
    const gaugeVisible=rearGaugeVisibility({
      gauge:!!rearGauge,crewView:state.crewView,townSeat:!!state.townSeat,tier:state.tier??0,
      paused:!!host.paused,bench:!!bench,panelOpen:salvagePanel.isOpen(),
      documentHidden:!!document.hidden,evacuationMode:state.evacuationMode??null,
      thermal:!!state.thermal,facing:!!gaugeView?.facing,onScreen:!!gaugeView?.onScreen,
      occluded:!!gaugeView&&!!host.camera&&typeof host.canSee==='function'
        &&!host.canSee(host.camera.position.x,host.camera.position.y,host.camera.position.z,
          gaugeView.world.x,gaugeView.world.y,gaugeView.world.z)
    });
    art.update?.({
      time:state.time??0,distance:state.distance??0,steering:state.steering??0,speed:state.speed??0,
      light:state.day??1,armor:current.armor,chassis:current.chassis,front:current.front,
      alert:state.stage==='overlook',thermal:!!state.thermal,
      companionSeated:evac.robot.status==='seated',hp:battle.hp,maxHp:battle.maxHp,rearGaugeVisible:gaugeVisible
    });
  });
  // Restore before the field loading cover drops; a road trip always wins.
  settleDefenseReward();
  refuge.resume();
  return host.adventure={state:battle,getProfile:()=>profileSave,defense,citizens,defenseView:()=>citizenView(citizens),getRepairs:()=>repairs,getRepairView:()=>repairView(repairs),repairArt,
    // 非公開の試作入口：検証ずみ受領票の受信・待機一覧・本編工房での明示確定だけ。
    rubbleCargo,minato:{offer:offerMinatoEvidence,pending:pendingMinatoClaims,confirm:confirmMinatoReceipt},dispose(){document.removeEventListener('visibilitychange',stopSalvageTalk);stopSalvageTalk();disposeAsase();salvageCaption.remove();globalThis.removeEventListener('storage',onStoreChange);for(const kind of ['pointerdown','click'])document.removeEventListener(kind,releasePoncoInput,true);outlaws.dispose();guildBoard.dispose();salvagePanel.dispose();salvageUI.remove();shotArt.dispose();ink.dispose();lookout.dispose();refuge.dispose();watchUI.remove();outcomeUI.remove();document.body.classList.remove('at-town-post','seat-aiming');reticle.remove();turretFrame.remove();nav.remove();for(const m of wreckModels)m.removeFromParent();
  canvas.removeEventListener('pointerdown',startAim);canvas.removeEventListener('pointermove',moveAim);
  for(const evt of ['pointerup','pointercancel','lostpointercapture'])canvas.removeEventListener(evt,endAim);
  window.removeEventListener('blur',resetAimDrag);window.removeEventListener('orientationchange',resetAimDrag);
  debris.dispose();salvage.dispose();salvageSound.dispose();evacArt.dispose();repairArt.dispose();scene.remove(focusMark,groundRing);groundRingGeometry.dispose();groundRingPaint.dispose();focusMark.geometry.dispose();focusMat.dispose();for(const k of ['pointerdown','pointerup','keydown'])document.removeEventListener(k,unlockAudio,{capture:true});}};
}
