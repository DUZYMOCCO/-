import * as hunt from '../04_encounters/encounters.js';
import * as garage from '../02_workshop/workshop.js';
import {mountWorkshop} from '../02_workshop/workbench.js';
import {createArtPack} from '../05_art/art-pack.js';
import {driveCompanion,receipt,controlsFor} from './foundation.js';
import {ROUTES,readSurvey,stampSurvey,townSupplies} from '../03_field/survey.js';
import {createDebris} from './debris.js';

import {createSalvage} from './scavenge.js';
import {createSalvageSound} from './scavenge-sound.js';

export function installAdventure(host) {
  const {THREE,scene,state}=host;
  let storage=null;
  try {storage=globalThis.localStorage;} catch {}
  state.survey=readSurvey(storage);
  let profileSave=storage?garage.loadWorkshop(storage):null;
  profileSave=profileSave??garage.createWorkshop();
  let current=garage.rideProfile(profileSave), bench=null,wrote=false,scrapTaken=false,ruinTaken=false;
  const runId=globalThis.crypto?.randomUUID?.()??String(Date.now())+'-'+Math.random().toString(36).slice(2);
  let player=()=>({x:state.x,z:state.z,heading:state.heading,speed:state.speed});
  const battle=hunt.createEncounters({loadout:current});
  state.hasGear=current.armorId!=='bare';
  let latest=null,events=[],stepCount=0;
  state.driveProfile=current;
  const art=createArtPack(THREE);
  if(host.carRoot&&art.car){host.carRoot.clear();host.carRoot.add(art.car);}
  if(host.giantRoot&&art.giant){host.giantRoot.clear();host.giantRoot.add(art.giant);}
    if(art.companion)scene.add(art.companion);
  let feet=null,wideDetail=null;
  const fine=[];
  art.giant?.traverse(o=>{if(o.userData.scopeDetail===true)fine.push(o);});
  const rear=()=>host.camera.aspect<.73?-.35:1.5;
  const companion={x:state.x+2.75,z:state.z+rear(),heading:state.heading,path:0,stuck:0,wait:0};
  const skins=new Map();
  const debris=createDebris(THREE,scene,host.heightAt);
  const salvageSound=createSalvageSound();
  const salvage=createSalvage(THREE,scene,host.heightAt,host.isBlocked,salvageSound.clank);
  const ringShape=new THREE.RingGeometry(.94,1,46);
  const ringMat=new THREE.MeshBasicMaterial({color:0xd7bf82,opacity:.7,transparent:true,side:THREE.DoubleSide,depthWrite:false});
    const ring=new THREE.Mesh(ringShape,ringMat);ring.rotation.x=-Math.PI/2;ring.visible=false;scene.add(ring);
  const cueMaterial=new THREE.MeshBasicMaterial({color:0xffc087,transparent:true,opacity:0,side:THREE.DoubleSide,depthWrite:false});
  const cue=new THREE.Mesh(ringShape,cueMaterial);cue.rotation.x=-Math.PI/2;cue.visible=false;scene.add(cue);
  let cueLife=0,cueSize=1;
  const nav=document.createElement('aside');nav.className='adventure-tools';
  nav.setAttribute('aria-label','探索と回収');
  nav.innerHTML='<div class="adventure-status" aria-live="off"></div><div class="adventure-buttons"><button type="button" data-power="main">主</button><button type="button" data-power="secondary">副</button><button type="button" data-power="special">特殊</button><button type="button" data-rescue hidden>工房へ救援</button></div>';
  document.body.append(nav);
  const soundBtn=document.createElement('button');
  soundBtn.type='button';soundBtn.id='scavenge-sound';
  let audible=true;
  const soundKey='iron-harbor:audio:v1';
  try{if(storage?.getItem(soundKey)==='off')audible=salvageSound.toggle();}catch{}
  function updateSound(){
    soundBtn.setAttribute('aria-pressed',String(audible));
    soundBtn.textContent='回収音：'+(audible?'入':'切');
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
  saveNote.textContent='帰還と製作・装備はこの端末に自動保存';
  function saveStatus(ok){
    saveNote.textContent=ok?'帰還と製作・装備はこの端末に自動保存':'保存できません。再読込すると記録が失われます。';
    if(!ok)saveNote.setAttribute('role','alert');else saveNote.removeAttribute('role');
  }
  saveStatus(!!storage);
  document.querySelector('#field-features')?.append(soundBtn,saveNote);
  const status=nav.querySelector('.adventure-status'),buttons=[...nav.querySelectorAll('[data-power]')];
  
    const rescue=nav.querySelector('[data-rescue]');
  rescue.addEventListener('click',()=>{
    if(!latest?.disabled)return;
    const home=host.markers?.find?.(m=>m.id==='workshop')??{x:0,z:0};
    state.x=home.x;state.z=home.z;state.speed=0;state.drift=0;state.heading=0;
    state.turnTarget=null;state.destination=null;state.hold='workshop';hold.reset();
    // The normal arrival on the next tick deposits field and monster cargo together.
    tell('工房に救援を頼んだ。集めた素材は持ち帰れた');
    push('rescue');
  });
  const hold=controlsFor(['main','secondary','special','interact']);
  const keyMap={KeyF:'main',Digit2:'secondary',Digit3:'special',KeyG:'interact'};
  const inputDown=e=>{
    if(!host.paused&&!bench&&keyMap[e.code]&&!e.repeat){e.preventDefault();salvageSound.unlock();hold.start(keyMap[e.code],e.code);}
  };
  const inputUp=e=>{if(keyMap[e.code])hold.end(e.code);};
  window.addEventListener('blur',hold.reset);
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
  function apply(next){
    profileSave=next;current=garage.rideProfile(next);state.hasGear=current.armorId!=='bare';
    state.driveProfile=current;
    hunt.setLoadout?.(battle,current);
    wrote=storage?garage.saveWorkshop(storage,next):false;
    saveStatus(wrote);
    if(!wrote&&!bench)tell('保存できません。再読込すると記録が失われます。');
    return wrote;
  }
  function tell(text){host.toast?.(text);}
  function push(type,extras={}){events.push({type,...extras});if(events.length>80)events.shift();}
  function addReceipt(id,materials={},chassis=null){
    if(!Object.values(materials).some(n=>n>0)&&!chassis)return false;
    const packet=receipt(runId,id,materials,chassis);
    const before=profileSave;
    const next=garage.receiveLoot(before,packet);
    if(next===before||next.returns===before.returns)return false;
    apply(next);push('craft_delivery',{materials:packet.materials,chassis});return true;
  }
  const holder=document.createElement('div');holder.className='adventure-workbench';holder.hidden=true;document.body.append(holder);
  function closeBench(next=profileSave){
    apply(next);bench?.destroy();bench=null;holder.hidden=true;
    const hud=document.querySelector('#field-hud');if(hud)hud.inert=false;
    if(state.atHome&&state.stage==='home'&&!state.destination){
      state.stage='outbound';state.turnTarget=0;state.speed=0;state.drift=0;state.hold=null;
    }
    document.querySelector('#field-message').hidden=true;
    nav.hidden=false;host.setPaused?.(false);hold.reset();push('workshop_closed');
  }
  function openBench(){
    if(bench)return;
    const hud=document.querySelector('#field-hud');if(hud)hud.inert=true;
    host.setPaused?.(true);holder.hidden=false;nav.hidden=true;hold.reset();push('workshop_opened');
    bench=mountWorkshop(holder,{state:profileSave,storageWarning:!storage||saveNote.hasAttribute("role"),onChange(next){return apply(next);},onLeave(next){closeBench(next??profileSave);}});
  }
  function onField(e){
    if(e.type==='discover'||e.type==='town')stampSurvey(state.survey,e.marker?.id,1,storage);
    if(e.type==='town'&&Object.hasOwn(ROUTES,e.marker?.id)){
      const route=ROUTES[e.marker.id];
      tell(route.good+'を積んだ。工房に戻ると'+garage.MATERIALS[route.material]+' ×'+route.amount);
    }
    if(e.type==='salvage'&&!scrapTaken){
      scrapTaken=true;
      push('field_salvage');
      salvageSound.pull();
    }
    if((e.type==='ruin'||e.type==='excavate')&&e.marker?.id==='relay'&&!ruinTaken&&!profileSave.garage.includes('skiff')){
      ruinTaken=true;
      push('rusted_chassis');
      tell('地面に埋もれた旧式車台を発見。帰還して登録');
    }
    if(e.type==='workshop'||e.type==='return'||e.type==='arrive'){
      const loot=hunt.returnCargo(battle,player())??{};
      const town=e.type==='return'?townSupplies(e.goods):[];
      const materials={scrap:(loot.scrap??0)+(scrapTaken?2:0),shell:loot.shell??0,coil:loot.coil??0};
      for(const row of town)materials[row.material]+=row.amount;
      if(addReceipt('return-'+(++stepCount),materials,ruinTaken?'skiff':null)){
        scrapTaken=false;ruinTaken=false;
        for(const row of town)stampSurvey(state.survey,row.id,2,storage);
        if(town.length)tell('町の荷を工房へ：'+town.map(row=>garage.MATERIALS[row.material]+' ×'+row.amount).join('、'));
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
  let lastStatus='';
  function syncVisual(data){
    if(!data)return;
    const byId=new Set();
    for(const m of data.enemies??[]){
      if(m.size!=='small')continue;
      byId.add(m.id);
      let group=skins.get(m.id);
      if(!group&&(art.scuttler||art.skipper)&&m.visible!==false){
        const design=m.kind==='skipper'?(art.skipper??art.scuttler):(art.scuttler??art.skipper);
        group=[...skins.values()].includes(design)?design.clone(true):design;
        skins.set(m.id,group);scene.add(group);
      }
      if(group){
        group.visible=m.visible!==false&&m.hp>0;
        group.position.set(m.x,host.heightAt(m.x,m.z)+(m.lift??0),m.z);
        group.rotation.y=-m.heading;
        const amount=m.pose==='windup'?.93:1;
        const s=m.size==='medium'?1.8:1;
        group.scale.set(s,s*amount,s);
      }
    }
    for(const [id,g] of skins){if(!byId.has(id))g.visible=false;}
    salvage.sync(data.drops??[]);
    if(data.circle){
      const {x,z,r}=data.circle;
      ring.visible=(!data.atHome)&&(data.focus!=null||hold.peek('main'));
      ring.position.set(x,host.heightAt(x,z)+.1,z);ring.scale.set(r,r,1);
      ringMat.color.set(data.focus!=null?0xefc880:0xc2b08b);
    }
    if(art.companion){
      art.companion.position.set(companion.x,host.heightAt(companion.x,companion.z),companion.z);
      art.companion.rotation.y=-companion.heading;
    }
    const text='耐久 '+Math.ceil(data.hp??100)+' / '+(data.maxHp??100)+'　積荷 '+(Object.values(data.cargo??{}).reduce((a,b)=>a+b,0)+(scrapTaken?2:0)+Object.keys(state.cargoGoods??{}).length);
    if(text!==lastStatus){status.textContent=text;lastStatus=text;}
    for(const btn of buttons)btn.hidden=data.disabled;
    rescue.hidden=!data.disabled;
    state.disabled=data.disabled;
    state.hasPickedParts=Object.values(data.cargo??{}).some(n=>n>0);
  }
  host.on('step',({dt})=>{
    if(bench)return;
        const a=state.heading,px=state.x,pz=state.z;
    const c=Math.cos(a),s=Math.sin(a);
    driveCompanion(companion,{...player(),rear:rear(),side:2.75},dt,(x,z)=>{
      const dx=x-px,dz=z-pz;
      const side=dx*c+dz*s,along=dx*s-dz*c;
      return (Math.abs(side)<(current.chassis==='skiff'?2.49:2.21)&&Math.abs(along)<3.14)||
        (host.isBlocked?.(x,z,.46)??false);
    });
    const input=hold.sample();
    // Ask the existing encounter rules to collect; they alone validate line of sight,
    // distance, breakdown and each one-time claim. Driving inputs are untouched.
    if(battle.drops.length)input.interact=true;
    latest=hunt.tick(battle,dt,player(),input,hooks);
    if(!latest)return; if(latest.disabled)state.speed=0;
    for(const e of latest.events??[]){
      push(e.type);
      if(e.type==='drop'){
        const m=battle.enemies.find(o=>o.id===e.enemyId);
        const drop=latest.drops.find(d=>d.id===e.id)??(m&&{id:e.id,x:m.x,z:m.z,materials:e.materials,visible:true});
        if(drop)salvage.spawned(drop);
        if(m?.size==='small'&&debris.burst(m,m.x-px,m.z-pz))push('small_shatter',{id:m.id});

      }
      if(['pulse','dazed','special'].includes(e.type)&&latest.circle){
        const {x,z,r}=latest.circle;
        cueLife=.34;cueSize=r*(e.type==='special'?1.22:.69);
        cue.position.set(x,host.heightAt(x,z)+.24,z);
        cueMaterial.color.set(e.type==='pulse'?0xffbb71:e.type==='special'?0x9dd1dc:0xb8a8e6);
      }
      if(e.type==='claimed'){
        if(salvage.claim(e.id)){salvageSound.pull();push('salvage_pulled',{id:e.id});}
        if(!scrapTaken)tell('部品を自動回収。工房に持ち帰ろう');
      }
      if(e.type==='breakdown')tell('「工房へ救援」で素材を持ち帰れます');
    }
    syncVisual(latest);
  });
    host.on('render',({dt=1/60}={})=>{
    if(feet===null&&host.giantRoot&&art.alignGiant)
      feet=art.alignGiant((x,z)=>host.heightAt(x,z));
    const detailed=(hooks.tier>=2)||Math.hypot((host.giantRoot?.position.x??67)-state.x,(host.giantRoot?.position.z??-755)-state.z)<255;
    if(detailed!==wideDetail){for(const o of fine)o.visible=detailed;wideDetail=detailed;}
    if(!host.paused){debris.update(dt);salvage.update(dt,state);}
    if(cueLife>0){
      cueLife=Math.max(0,cueLife-dt);const t=1-cueLife/.34;
      cue.visible=cueLife>0;cueMaterial.opacity=(1-t)*.59;
      cue.scale.setScalar(cueSize*(.55+t*.82));
    }
    art.update?.({
      time:state.time??0,distance:state.distance??0,steering:state.steering??0,speed:state.speed??0,
      light:state.day??1,armor:current.armor,chassis:current.chassis,
      alert:state.stage==='overlook',thermal:!!state.thermal,companionTravel:companion.path
    });
  });
  return {state:battle,getProfile:()=>profileSave,dispose(){debris.dispose();salvage.dispose();salvageSound.dispose();for(const k of ['pointerdown','pointerup','keydown'])document.removeEventListener(k,unlockAudio,{capture:true});}};
}