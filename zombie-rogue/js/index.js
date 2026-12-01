import original from '../../zombie-tps/js/index.js?v=46';
import {Game} from '../../zombie-tps/js/game.js?v=46';
import {Input} from '../../zombie-tps/js/input.js?v=46';
import {normalizeSave} from '../../zombie-tps/js/rules.js?v=46';
import {Sfx} from '../../zombie-tps/js/sfx.js?v=46';
import {BgmPlayer} from '../../zombie-tps/js/bgm.js?v=46';
import * as THREE from '../../zombie-tps/vendor/three.module.min.js';
import {loadCss} from '../../common/js/load-css.js';
import {storage} from '../../common/js/storage.js';
import {attachScenery} from './scenery.mjs';
import {createField,stepField,act,distance} from './field.mjs?v=18';
import {connectCombat,pickRandomSpawn,applyLootToStock} from './combat.mjs?v=15';
import {baseCost} from './base.mjs';
import {currentShelterDef,nextShelterDef,canUpgradeShelter,isOfficialBase} from './shelter.mjs?v=17';
import {STRUCTURE_DEFS,canPlaceStructure,hasNearbyStructure,stepStructures} from './structures.mjs?v=18';
import {TECH_RECIPES,MELEE_RECIPES,GUN_RECIPES,TRAP_TECH_REQ,VEHICLE_TECH_REQ,currentTier,hasGun,hasTech,canCraftTrap,canCraftVehicle,activeMeleeDef,activeRangedDef,activeLoadout} from './arsenal.mjs?v=9';
import {ARMOR_SLOTS,ARMOR_DEFS,armorTotals} from './armor.mjs?v=13';
import {createCharVisuals} from './char_visuals.mjs?v=13';
import {MATERIAL_RECIPES,canRefine,productionStage} from './refinery.mjs?v=10';
import {ARROW_TYPES,consumeArrow,triggerGuard,stepMeleeArts} from './melee_arts.mjs?v=10';
import {BLUEPRINT_DEFS,rollBlueprintDrop,blueprintProgress} from './blueprints.mjs?v=10';
import {STAT_DEFS,MASTERY_DEFS,rankOf,levelProgress,gainXp,growthBonuses,serializeGrowth,createGrowthState} from './growth.mjs?v=12';
import {TRAP_DEFS,stepTraps} from './traps.mjs?v=4';
import {VEHICLE_DEFS,toggleMount,stepVehicle} from './vehicles.mjs?v=4';
import {chainExplosion} from './monsters.mjs?v=5';
import {STEALTH_CFG,stepStealth,findStealthTarget,tryStealthKill,alertNoise} from './stealth.mjs?v=14';
import {ENCOUNTER_IDS,spawnEncounter,stepEncounters} from './encounters.mjs?v=7';
import {throwPebble,deploySmoke,consumeSuppressorShot,stepGadgets} from './gadgets.mjs?v=7';
import {stepCombo,comboBuffs} from './combos.mjs?v=7';
import {stepFactionFights} from './factions.mjs?v=7';
import {createProps3D} from './props3d.mjs?v=18';

// A pending browser autoplay request may reject when the player returns to the hub.
class FieldSfx extends Sfx {
 unlock(){
  if(!this.ctx)return super.unlock();
  if(this.ctx.state==='suspended'&&!this.pendingResume){
   this.pendingResume=this.ctx.resume().catch(()=>{}).finally(()=>{this.pendingResume=null;});
  }
  this.bgm?.tick();
 }
}
const title='ゾンビストライク：境界街';
const GROWTH_KEY='zombie_rogue_growth_v1';
const btn=(id,text,disabled=false,cls='')=>`<button data-field="${id}" ${cls?`class="${cls}"`:''} ${disabled?'disabled':''}>${text}</button>`;
const settings=()=>({...normalizeSave(null),map:'city',autoFire:true});
const fmtTime=s=>{const t=Math.max(0,Math.floor(s||0));return `${String(Math.floor(t/60)).padStart(2,'0')}:${String(t%60).padStart(2,'0')}`;};
function markers(game,sites){
 const group=new THREE.Group(),homeGrp=new THREE.Group(),fire=new THREE.Group(),tent=new THREE.Group(),lean=new THREE.Group(),shack=new THREE.Group(),outpost=new THREE.Group(),bastion=new THREE.Group(),fortress=new THREE.Group(),wall=new THREE.Group(),clinic=new THREE.Group();
 homeGrp.add(fire,tent,lean,shack,outpost,bastion,fortress,wall,clinic);group.add(homeGrp);
 function mesh(parent,geometry,color,x,y,z,ry=0,rx=0){const m=new THREE.Mesh(geometry,new THREE.MeshLambertMaterial({color}));m.position.set(x,y,z);if(ry)m.rotation.y=ry;if(rx)m.rotation.x=rx;parent.add(m);return m;}
 for(const [i,s] of sites.entries()){
  if(!i)continue;
  const ring=mesh(group,new THREE.TorusGeometry(1.25,.095,5,28),0xffb72c,s.x,.18,s.z);ring.rotation.x=Math.PI/2;
  mesh(group,new THREE.CylinderGeometry(.06,.12,3.3,5),0xffb72c,s.x,1.65,s.z);
  mesh(group,new THREE.OctahedronGeometry(.5),0xffb72c,s.x,3.5,s.z);
 }
 // Lv.1 焚き火＆寝袋
 mesh(fire,new THREE.CylinderGeometry(.38,.48,.14,6),0x4b3b2c,1.4,.07,1.0);
 mesh(fire,new THREE.OctahedronGeometry(.24),0xff8a2a,1.4,.32,1.0);
 mesh(fire,new THREE.BoxGeometry(.85,.14,1.85),0x4f6d7a,-.2,.07,0);
 // Lv.2 野営テント
 mesh(tent,new THREE.ConeGeometry(1.35,1.55,4),0x6b7c54,0,.78,0,Math.PI/4);
 // Lv.3 トタン仮小屋（柱＋傾いたトタン屋根＋木箱）
 for(const px of [-1.1,1.1])for(const pz of [-1.0,1.0])mesh(lean,new THREE.BoxGeometry(.14,1.9,.14),0x6a5038,px,.95,pz);
 mesh(lean,new THREE.BoxGeometry(2.6,.12,2.4),0x7c8a92,0,1.95,0,0,.16);
 mesh(lean,new THREE.BoxGeometry(.7,.6,.7),0x8c6d46,-.6,.3,.5);
 // Lv.4 木造の小屋
 mesh(shack,new THREE.BoxGeometry(2.6,1.9,2.4),0x7c5a3a,0,.95,0);
 mesh(shack,new THREE.ConeGeometry(2.2,1.1,4),0x4e3b2b,0,2.45,0,Math.PI/4);
 mesh(shack,new THREE.BoxGeometry(.7,1.2,.08),0x3a281c,0,.6,-1.22);
 // Lv.5 柵付き前哨基地（ここから拠点認定：青い無線塔＋木の防柵）
 const ring=mesh(outpost,new THREE.TorusGeometry(3,.095,5,28),0x26e9eb,0,.18,0);ring.rotation.x=Math.PI/2;
 mesh(outpost,new THREE.CylinderGeometry(.06,.12,5.4,5),0x26e9eb,0,2.7,0);
 mesh(outpost,new THREE.OctahedronGeometry(.85),0x26e9eb,0,5.8,0);
 for(const side of [-1,1])mesh(outpost,new THREE.BoxGeometry(2.8,.95,.18),0x6b4e34,0,.48,side*2.7);
 // Lv.6 鉄壁の砦（周囲を囲む鋼鉄壁＋監視櫓）
 for(const side of [-1,1]){mesh(bastion,new THREE.BoxGeometry(3.8,1.3,.32),0x485860,0,.65,side*3.2);mesh(bastion,new THREE.BoxGeometry(.32,1.3,3.8),0x485860,side*3.2,.65,0);}
 mesh(bastion,new THREE.BoxGeometry(1.1,3.2,1.1),0x3b4850,-2.4,1.6,-2.4);
 // Lv.7 要塞ベース（4隅の監視塔＋サーチライト）
 for(const sx of [-3.2,3.2])for(const sz of [-3.2,3.2]){mesh(fortress,new THREE.BoxGeometry(.9,3.8,.9),0x2d383e,sx,1.9,sz);mesh(fortress,new THREE.BoxGeometry(.5,.28,.5),0xffe68a,sx,3.95,sz);}
 // 防壁・救護所
 for(const side of [-1,1])mesh(wall,new THREE.BoxGeometry(.3,.85,2.3),0x577781,side*2.8,.45,0);
 mesh(clinic,new THREE.BoxGeometry(1.3,.8,.8),0xe3f4e9,2,.4,2);mesh(clinic,new THREE.BoxGeometry(.25,.08,.68),0xdb4b55,2,.84,2);mesh(clinic,new THREE.BoxGeometry(.68,.08,.25),0xdb4b55,2,.85,2);
 homeGrp.visible=false;
 game.scene.add(group);
 return {
  sync(base,shelter=null){
   const lv=shelter?.level??0;
   homeGrp.visible=lv>0;
   if(lv>0&&shelter.x!=null)homeGrp.position.set(shelter.x,0,shelter.z);
   fire.visible=lv>=1&&lv<=3;
   tent.visible=lv===2;
   lean.visible=lv===3;
   shack.visible=lv>=4;
   outpost.visible=lv>=5;
   bastion.visible=lv>=6;
   fortress.visible=lv>=7;
   wall.visible=lv>=5&&base.wall>0;
   clinic.visible=lv>=5&&base.infirmary>0;
   wall.scale.y=1+Math.min(4,base.wall)*.2;
  },
  dispose(){group.removeFromParent();group.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});}
 };
}
function createApp(){return Object.assign(Object.create(original),{
 persist(){this.bankDirty=false;},updateTitle(){},
 mount(container,back){
  this.container=container;this.onBackToHub=back;this.save=settings();this.alive=true;this.bookTab='weapons';this.holdAlt={ascend:false,descend:false};
  this.buildDOM();this.updateMeleeBtn();this.root.classList.add('zr');
  this.el('.zt-title').innerHTML=`<section class="zr-panel zr-title"><small>境界街防衛無線　//　ROGUELIKE OPEN WORLD</small><h1>${title}</h1><p>銃なし・木の棒1本からスタート。山賊クラン同士やゾンビの抗争が渦巻く街で、スニーク＆ステルスキル・石ころ・煙幕・罠・銃器・バイク・戦車・ヘリまで1から積み上げろ。</p><p>横持ち推奨：左移動／右視点。Cでスニーク、Fでステルスキル、Gで石ころ、Xで煙幕、Eで乗降、Pで手帳。</p><div class="zr-actions">${btn('start','探索を始める')}${btn('hub','工房へ戻る')}</div><div class="zt-title-err" role="alert"></div></section><div class="zt-optpanel hidden"></div>`;
  const lock=this.canvas.requestPointerLock?.bind(this.canvas);
  if(lock)this.canvas.requestPointerLock=(...args)=>lock(...args)?.catch(()=>{});
  this.el('.zt-pausescr').innerHTML='<section class="zr-panel zr-book"></section>';
  this.el('.zt-over [data-ui="title"]').outerHTML=btn('hub','工房へ戻る');
  this.el('.zt-retrybtn').outerHTML=btn('retry','再出撃');
  this.root.insertAdjacentHTML('beforeend',
   '<div class="zr-strip" hidden><b></b><span></span><button data-field="book">手帳</button></div>'+
   '<div class="zr-dock" hidden><button data-field="sneak">スニーク</button><button data-field="parry">パリィ</button><button data-field="pebble">石ころ</button><button data-field="smoke">煙幕</button><button data-field="stealthkill" class="zr-killbtn" hidden>ステルスキル</button><button data-field="mount" hidden>乗る</button><button data-hold="ascend" hidden>上昇▲</button><button data-hold="descend" hidden>下降▼</button></div>'
  );
  this.strip=this.el('.zr-strip');this.dock=this.el('.zr-dock');
  this.sfx=new FieldSfx(storage.getSoundMuted());this.bgm=new BgmPlayer(this.sfx);this.sfx.initBgm(this.bgm);
  try{
   const hud=this.makeHud();hud.over=()=>this.end();this.game=new Game(this.canvas,hud,this.sfx,this.save);this.input=new Input(this.touch,this.canvas);this.game.clearSuitInput=()=>this.input.clearSuit();this.applySens();this.onResize();
   this.charVisuals=createCharVisuals(THREE);
   this.field=createField(this.game.map,storage.get(GROWTH_KEY,null));this.meanFrame=16.7;this.restore=connectCombat(this.game,()=>this.field,()=>this.meanFrame,Math.random,this.charVisuals);
   this.landmarks=markers(this.game,this.field.sites);this.landmarks.sync(this.field.base,this.field.shelter);
   this.scenery=attachScenery(this.game.scene,THREE,{half:this.game.map.half,map:this.game.map});
   this.props3d=createProps3D(this.game.scene,THREE);
  }catch(e){console.error(e);this.el('.zt-title-err').textContent='3D画面を起動できませんでした。WebGL対応ブラウザで開いてください。';this.el('[data-field="start"]').disabled=true;}
  this.bind();
  this.onViewportResize=()=>{this.onResize();clearTimeout(this.oriTimer);this.oriTimer=setTimeout(()=>this.alive&&this.onResize(),180);};
  window.addEventListener('orientationchange',this.onViewportResize);
  window.visualViewport?.addEventListener('resize',this.onViewportResize);
  this.click=e=>{const b=e.target.closest('[data-field]');if(!b||b.disabled)return;this.sfx.unlock();this.command(b.dataset.field);};
  this.root.addEventListener('click',this.click);
  this.onHoldDown=e=>{const b=e.target.closest('[data-hold]');if(!b)return;e.preventDefault();this.holdAlt[b.dataset.hold]=true;b.classList.add('on');};
  this.onHoldUp=()=>{this.holdAlt.ascend=false;this.holdAlt.descend=false;for(const b of this.dock.querySelectorAll('[data-hold]'))b.classList.remove('on');};
  this.dock.addEventListener('pointerdown',this.onHoldDown);
  window.addEventListener('pointerup',this.onHoldUp);
  window.addEventListener('pointercancel',this.onHoldUp);
  this.onKey=e=>{
   if(!this.game||this.game.state!=='play')return;
   if(e.code==='KeyC'||(e.code==='ShiftLeft'&&!this.field.vehicles.mountedId)){this.command('sneak');}
   else if(e.code==='KeyE'){this.command('mount');}
   else if(e.code==='KeyG'){this.command('pebble');}
   else if(e.code==='KeyX'){this.command('smoke');}
   else if(e.code==='KeyB'){this.command('parry');}
   else if(e.code==='KeyF'&&this.field.stealthTarget){e.preventDefault();this.command('stealthkill');}
  };
  window.addEventListener('keydown',this.onKey);
  this.lastAmmo=null;
  this.last=performance.now();this.loop=this.loop.bind(this);this.raf=requestAnimationFrame(this.loop);
 },
 command(id){
  if(id==='hub'){this.saveGrowth();this.back();return;}if(id==='start'||id==='retry'){this.restart();return;}
  if(id==='book'){this.pause();return;}if(id==='resume'){this.resume();return;}
  if(id==='reset_growth'){
   this.field.growth=createGrowthState();this.field.growthDirty=true;this.saveGrowth();
   this.game.maxHp=100;this.game.hp=Math.min(this.game.hp,100);this.game.pushHud(true);
   this.field.message='成長データを初期化した';this.book();return;
  }
  if(id.startsWith('tab:')){this.bookTab=id.slice(4);this.book();return;}
  if(id==='sneak'){
   if(this.field.vehicles.mountedId)return;
   const next={stand:'crouch',crouch:'prone',prone:'stand'}[this.field.stance||'stand']||'stand';
   this.field.stance=next;
   this.field.sneaking=next!=='stand';
   this.field.message=next==='crouch'?'しゃがみ姿勢：腰を落として静かに移動（背後からステルスキル可）':next==='prone'?'伏せ・匍匐姿勢：地面に寝そべり極限まで身を隠す':'立ち姿勢に戻った';
   this.refresh();return;
  }
  if(id==='parry'){
   if(this.field.vehicles.mountedId)return;
   triggerGuard(this.field.meleeArts);
   this.field.message='パリィ構え！（0.45秒ガード）';
   this.sfx.swish?.('bat');
   this.refresh();return;
  }
  if(id==='pebble'){
   const yaw=this.game.yaw||0;
   const tx=this.game.pos.x-Math.sin(yaw)*8, tz=this.game.pos.z-Math.cos(yaw)*8;
   const r=throwPebble(this.field.gadgets,tx,tz);
   if(r){this.field.message='石ころを投げた！ 周囲の敵の注意を逸らした';this.sfx.thud?.();}
   this.refresh();return;
  }
  if(id==='smoke'){
   const r=deploySmoke(this.field.gadgets,this.field.stock,this.game.pos.x,this.game.pos.z);
   if(r){
    this.field.message='煙幕を展開！ 敵の視界を遮った';
    for(const z of this.game.zombies){if(z.alive&&distance(z,this.game.pos)<12){z.alerted=false;z.aware=0;}}
    this.sfx.swap?.();
   }else{
    this.field.message='煙幕弾（布1 鉄1）が足りない';
   }
   this.refresh();return;
  }
  if(id==='stealthkill'){this.doStealthKill();return;}
  if(id==='mount'){
   const res=toggleMount(this.field.vehicles,this.game.pos,4.5);
   if(res.action==='mounted'){
    this.field.stance='stand';this.field.sneaking=false;
    const def=VEHICLE_DEFS[res.vehicle.vehicleId];
    this.field.message=`${def.name}に搭乗！ 群れを薙ぎ倒せ！`;
    this.sfx.swap?.();
   }else if(res.action==='dismounted'){
    this.game.pos.y=0;this.game.vy=0;this.game.onGround=true;
    this.field.message='乗り物から降りた';
    this.sfx.swap?.();
   }
   this.refresh();return;
  }
  if(this.game.state!=='pause')return;
  if(act(this.field,this.game,id)){
   this.landmarks.sync(this.field.base,this.field.shelter);this.syncArsenal();this.syncArmor();this.game.pushHud(true);
   if(id==='shelter_upgrade'){
    const sd=currentShelterDef(this.field.shelter);
    this.field.message=sd.isBase?`「${sd.name}」が完成！ ここから正式な拠点として防衛・増設が可能！`:`「${sd.name}」を建てた（キャンプレベル・休憩回復可）`;
    this.book();return;
   }
   if(id==='shelter_rest'){this.field.message='キャンプで休んで体力と感染を回復した！';this.book();return;}
   if(id.startsWith('tech:')){this.field.message=`${TECH_RECIPES[id.slice(5)].name}が完了！ 新たな生産ルートが解放された！`;this.book();return;}
   if(id.startsWith('armor:')){const ar=ARMOR_DEFS[id.slice(6)];this.field.message=`防具「${ar.name}」を装備した！`;this.book();return;}
   if(id.startsWith('unequip:')){this.field.message='防具を外した';this.book();return;}
   if(id.startsWith('refine:')){const r=MATERIAL_RECIPES[id.slice(7)];this.field.message=`${r.name}を精製した（段階：${productionStage(this.field.refinery)}）`;this.book();return;}
   if(id.startsWith('arrow_craft:')){const a=ARROW_TYPES[id.slice(12)];this.field.message=`${a.name}をクラフトした！`;this.book();return;}
   if(id.startsWith('arrow_sel:')){const a=ARROW_TYPES[id.slice(10)];this.field.message=`矢種を${a.name}に切り替えた`;this.book();return;}
   if(id==='sharpen'){this.field.message=hasNearbyStructure(this.field.structures,this.game.pos,'workbench',5)?'作業台で武器を無料で研いだ！ 35秒間 物理ダメージ1.3倍！':'武器を研いだ！ 30秒間 物理ダメージ1.3倍！';this.book();return;}
   if(id.startsWith('struct:')){const st=STRUCTURE_DEFS[id.slice(7)];this.field.message=`${st.name}を建てた！`;this.resume();return;}
   if(id.startsWith('living:')){this.book();return;}
   if(id.startsWith('melee:')){this.field.message=`${MELEE_RECIPES[id.slice(6)].name}を装備した！`;this.book();return;}
   if(id.startsWith('gun:')){this.field.message=`${GUN_RECIPES[id.slice(4)].name}を装備した！`;this.book();return;}
   if(id.startsWith('gadget:')){
    this.field.message=id==='gadget:smoke'?'煙幕弾を1個クラフトした':'サプレッサー（消音18発）を装着した！';
    this.book();return;
   }
   if(id.startsWith('trap:')){this.field.message=`${TRAP_DEFS[id.slice(5)].name}を仕掛けた！`;this.resume();return;}
   if(id.startsWith('vehicle:')){this.field.message=`${VEHICLE_DEFS[id.slice(8)].name}をクラフトした！ 近づいて「乗る」`;this.resume();return;}
   this.field.message=({raid:'救援信号を送信。青い塔の近くで敵を迎撃！',medkit:'手当てした',wall:'バリケードを増設した',infirmary:'救護所を増設した',filter:'フィルターを交換した',plating:'防具を補強した'})[id];
   if(id==='raid'){this.resume();return;}
  }else this.field.message='物資が足りないか、今は使えません。';
  this.book();
 },
 doStealthKill(){
  if(!this.game||this.game.state!=='play'||this.field.vehicles.mountedId)return;
  const res=tryStealthKill(this.game.zombies,{x:this.game.pos.x,z:this.game.pos.z,sneaking:this.field.sneaking});
  if(!res)return;
  const z=res.target;
  const dx=z.x-this.game.pos.x, dz=z.z-this.game.pos.z;
  this.game.hitZombie(z,res.damage,true,{x:dx,y:0.2,z:dz},{x:z.x,y:1.2,z:z.z},{quiet:true,cause:'stealth',knock:1.5});
  this.field.stealthKills++;
  this.field.stock.scrap+=res.bonusScrap;
  this.field.stock.parts=(this.field.stock.parts||0)+res.bonusParts;
  const label=z.displayName||'敵';
  this.game.hud.kill?.(`${label}をステルスキル！`,true);
  this.sfx.thud?.();
  this.field.message=`${label}をステルスキル！ 鉄+${res.bonusScrap} 部品+${res.bonusParts}`;
  this.refresh();
 },
 syncArsenal(){
  if(!this.game||!this.field?.arsenal)return;
  const g=this.game, a=this.field.arsenal, mDef=activeMeleeDef(a);
  this.save.melee=mDef.engineId; g.settings.melee=mDef.engineId;
  g.refreshMelee?.();
  if(mDef.id==='stick'&&g.mW){
   g.mW={...g.mW,dmg:Math.max(10,Math.round(g.mW.dmg*mDef.dmgScale)),bleed:null};
  }
  const armed=hasGun(a);
  this.save.autoFire=armed; g.settings.autoFire=armed;
  this.root.classList.toggle('zr-unarmed',!armed);
  const ml=this.el('.zt-mlbl'); if(ml)ml.textContent=mDef.name;
  if(armed){
   const lo=activeLoadout(a);
   g.loadout=lo;
   const rDef=activeRangedDef(a);
   const target=rDef?.engineId&&lo.includes(rDef.engineId)?rDef.engineId:lo[0];
   if(target&&g.guns?.[target]){
    const gunObj=g.guns[target];
    if(!gunObj._origW)gunObj._origW=gunObj.w;
    const scale=rDef?.dmgScale??1;
    gunObj.w={...gunObj._origW,dmg:Math.max(6,Math.round(gunObj._origW.dmg*scale))};
    g.cur=target;g.showWeapon(target);
   }
  }else if(g.p?.holder){
   g.p.holder.visible=false;
  }
 },
 spawnNextEncounter(){
  const f=this.field, g=this.game;
  if(!f?.encounters||!this.restore?.spawnCustom)return;
  const pt=pickRandomSpawn(g,g.pos,18,38,f.sites[0],10);
  const kind=ENCOUNTER_IDS[Math.floor(Math.random()*ENCOUNTER_IDS.length)];
  const enc=spawnEncounter(f.encounters,kind,pt.x,pt.z);
  if(!enc)return;
  for(const gd of enc.guards){
   this.restore.spawnCustom(gd.kind,gd.faction,gd.clan,gd.x,gd.z,gd.yaw,false);
  }
  f.message=`新イベント：${enc.name}（${Math.round(distance(g.pos,enc))}m）`;
 },
 saveGrowth(){
  if(!this.field?.growth)return;
  storage.set(GROWTH_KEY,serializeGrowth(this.field.growth));
  this.field.growthDirty=false;
 },
 syncArmor(){
  if(!this.game||!this.field?.armor)return;
  const at=armorTotals(this.field.armor), gb=growthBonuses(this.field.growth);
  const nextMax=100+gb.maxHpBonus+at.hpBonus;
  const diff=nextMax-(this.game.maxHp||100);
  this.game.maxHp=nextMax;
  if(diff>0)this.game.hp=Math.min(nextMax,(this.game.hp||100)+diff);
  else this.game.hp=Math.min(nextMax,this.game.hp||100);
  // プレイヤー3Dモデルにも装備中の兜・鎧・マントを反映
  const eq=this.field.armor.equipped;
  const headD=eq.head?ARMOR_DEFS[eq.head]:null;
  const bodyD=eq.body?ARMOR_DEFS[eq.body]:null;
  const cloakD=eq.cloak?ARMOR_DEFS[eq.cloak]:null;
  this.charVisuals?.applyLook?.(this.game.p,{
   primaryColor:cloakD?.color||bodyD?.color||0x3b444c,
   accentColor:bodyD?.color||headD?.color||0xd94b38,
   hairStyle:eq.head==='cloth_hood'?'hood':eq.head?'helmet':'bald',
   accessory:eq.head==='gasmask_helm'?'gasmask':'none',
   outfit:eq.body==='exo_armor'||eq.body==='kevlar_vest'?'tactical':eq.body==='chainmail'?'chainmail':eq.body==='scrap_plate'?'scrap_plate':eq.body==='leather_vest'?'leather':'rags',
   cape:eq.cloak==='warlord_cape'?'clan_banner':eq.cloak==='shadow_cloak'?'hooded_cloak':eq.cloak==='rag_cloak'?'tattered':'none',
   armorVisual:Boolean(eq.body&&eq.body!=='leather_vest'),
  });
 },
 restart(){
  this.saveGrowth();
  this.save=settings();this.game.settings=this.save;this.field=createField(this.game.map,storage.get(GROWTH_KEY,null));this.restore?.reset?.();
  this.landmarks.sync(this.field.base,this.field.shelter);this.runBank=0;this.lastAmmo=null;this.holdAlt.ascend=this.holdAlt.descend=false;
  this.input.reset();this.game.startGame();
  // 原作の自動配置ロボ・仲間・パワードスーツ・戦車を完全撤去（完全な孤独スタート＆勝手なスコア加算を防止）
  this.game.endRobot?.();this.game.endArmy?.();this.game.endGuests?.();this.game.endSuit?.();this.game.endTank?.();
  this.syncArmor();this.game.hp=this.game.maxHp;
  this.syncArsenal();this.spawnNextEncounter();
  this.bgm.resume();this.last=performance.now();this.refresh();
 },
 show(which){
  original.show.call(this,which);
  if(this.strip)this.strip.hidden=which!=='play';
  if(this.dock)this.dock.hidden=which!=='play';
  if(which==='pause')this.book();
 },
 book(){
  const f=this.field,b=f.base,s=f.stock,a=f.arsenal,home=distance(f.sites[0],this.game.pos)<=4,can=home&&!f.defending;
  const tab=this.bookTab||'weapons';
  const bpProg=blueprintProgress(f.blueprints);
  const tabs=`<div class="zr-tabs">${btn('tab:weapons',`武器 (${a.unlockedGuns.length})`,false,tab==='weapons'?'sel':'')}${btn('tab:armor',`防具 (防${armorTotals(f.armor).defense})`,false,tab==='armor'?'sel':'')}${btn('tab:growth',`成長 (筋${f.growth.stats.str.lv}/頑${f.growth.stats.tough.lv})`,false,tab==='growth'?'sel':'')}${btn('tab:refine',`精製・矢 (${productionStage(f.refinery)})`,false,tab==='refine'?'sel':'')}${btn('tab:build',`建築 (${f.structures.items.length}/24)`,false,tab==='build'?'sel':'')}${btn('tab:gear','装備・拠点',false,tab==='gear'?'sel':'')}${btn('tab:traps',`罠 (${f.traps.traps.length}/12)`,false,tab==='traps'?'sel':'')}${btn('tab:vehicles',`乗り物 (${f.vehicles.vehicles.length})`,false,tab==='vehicles'?'sel':'')}</div>`;
  const stat=`<p class="zr-stat">鉄${s.scrap} 布${s.cloth} 薬${s.meds} 部${s.parts||0} 燃${s.fuel||0} ｜ 火薬${s.gunpowder||0} 鋼${s.steel||0} ばね${s.spring||0} 爆薬${s.explosive||0} ｜ 設計図${bpProg.ownedCount}/${bpProg.totalCount}</p>`;
  let body='';
  if(tab==='weapons'){
   const costStr=c=>[c.scrap?`鉄${c.scrap}`:'',c.cloth?`布${c.cloth}`:'',c.parts?`部${c.parts}`:'',c.fuel?`燃${c.fuel}`:''].filter(Boolean).join(' ');
   const techs=Object.values(TECH_RECIPES).map(tc=>{
    const done=hasTech(a,tc.id);
    const reqOk=!tc.reqTech||hasTech(a,tc.reqTech);
    const lack=!done&&(!reqOk||s.scrap<tc.cost.scrap||s.cloth<tc.cost.cloth||(s.parts||0)<tc.cost.parts||(s.fuel||0)<tc.cost.fuel);
    const tag=done?'開発済':!reqOk?'前提未達':costStr(tc.cost);
    return btn(`tech:${tc.id}`,`${tc.name} ／ ${tag}`,done||lack,done?'sel':'');
   }).join('');
   const melees=Object.values(MELEE_RECIPES).map(m=>{
    const owned=a.unlockedMelee.includes(m.id), eq=a.melee===m.id;
    const techOk=!m.reqTech||hasTech(a,m.reqTech);
    const lack=!owned&&(!techOk||(s.scrap<m.cost.scrap)||(s.cloth<m.cost.cloth)||((s.parts||0)<m.cost.parts));
    const tag=eq?'装備中':owned?'装備する':!techOk?`要:${TECH_RECIPES[m.reqTech].name}`:costStr(m.cost);
    return btn(`melee:${m.id}`,`T${m.tier} ${m.name} ／ ${tag}`,eq||lack,eq?'sel':'');
   }).join('');
   const guns=Object.values(GUN_RECIPES).map(gn=>{
    const owned=a.unlockedGuns.includes(gn.id), eq=a.equippedGun===gn.id;
    const techOk=!gn.reqTech||hasTech(a,gn.reqTech);
    const lack=!owned&&(!techOk||(s.scrap<gn.cost.scrap)||(s.cloth<gn.cost.cloth)||((s.parts||0)<gn.cost.parts)||((s.fuel||0)<gn.cost.fuel));
    const tag=eq?'装備中':owned?'装備する':!techOk?`要:${TECH_RECIPES[gn.reqTech].name}`:costStr(gn.cost);
    return btn(`gun:${gn.id}`,`T${gn.tier} ${gn.name} ／ ${tag}`,eq||lack,eq?'sel':'');
   }).join('');
   body=`<div class="zr-grid" style="margin-bottom:6px">${techs}</div><div class="zr-book-cols"><div class="zr-col"><h3>物理近接（現在：T${currentTier(a)} / ${activeMeleeDef(a).name}）</h3><div class="zr-grid">${melees}</div></div><div class="zr-col"><h3>弓・パイプ銃〜重火器</h3><div class="zr-grid">${guns}</div></div></div>`;
  }else if(tab==='armor'){
   const at=armorTotals(f.armor), eq=f.armor.equipped, unl=f.armor.unlocked;
   const slotNames={head:'頭',body:'胴',cloak:'マント',legs:'脚'};
   const costStr=c=>[c.scrap?`鉄${c.scrap}`:'',c.cloth?`布${c.cloth}`:'',c.parts?`部${c.parts}`:'',c.fuel?`燃${c.fuel}`:''].filter(Boolean).join(' ');
   const makeList=slots=>slots.map(sl=>{
    const items=Object.values(ARMOR_DEFS).filter(d=>d.slot===sl).map(d=>{
     const owned=unl.includes(d.id), wearing=eq[sl]===d.id;
     const techOk=!d.reqTech||hasTech(a,d.reqTech);
     const lack=!owned&&(!techOk||s.scrap<d.cost.scrap||s.cloth<d.cost.cloth||(s.parts||0)<d.cost.parts||(s.fuel||0)<d.cost.fuel);
     const tag=wearing?'装備中':owned?'装備':!techOk?`要:${TECH_RECIPES[d.reqTech].name}`:costStr(d.cost);
     return btn(`armor:${d.id}`,`T${d.tier} ${d.name} ／ ${tag}`,wearing||lack,wearing?'sel':'');
    }).join('');
    return `<h3>${slotNames[sl]}（${eq[sl]?ARMOR_DEFS[eq[sl]].name:'なし'}）</h3><div class="zr-grid">${items}</div>`;
   }).join('');
   body=`<p>合計防御 ${at.defense}（被ダメ${Math.round(at.dmgMul*100)}%）｜HP+${at.hpBonus}｜速度×${at.speedMul.toFixed(2)}｜隠密×${at.stealthMul.toFixed(2)}｜感染耐性${Math.round(at.infectResist*100)}%</p><div class="zr-book-cols"><div class="zr-col">${makeList(['head','cloak'])}</div><div class="zr-col">${makeList(['body','legs'])}</div></div>`;
  }else if(tab==='growth'){
   const gr=f.growth, gb=growthBonuses(gr);
   const row=(name,node)=>`<p><b>${name}</b> Lv.${node.lv}（${rankOf(node.lv)}） ${Math.floor(levelProgress(node)*100)}%</p>`;
   const stHtml=Object.values(STAT_DEFS).map(d=>row(d.name,gr.stats[d.id])).join('');
   const maHtml=Object.values(MASTERY_DEFS).map(d=>row(d.name,gr.masteries[d.id])).join('');
   body=`<div class="zr-book-cols"><div class="zr-col"><h3>基礎能力（最大HP ${100+gb.maxHpBonus}／被ダメ ${Math.round(gb.defMul*100)}%）</h3>${stHtml}${btn('reset_growth','成長を初期化')}</div><div class="zr-col"><h3>武器種別熟練（最高Lv.100 伝説）</h3>${maHtml}</div></div>`;
  }else if(tab==='refine'){
   const costStr=c=>Object.entries(c||{}).filter(([,v])=>v>0).map(([k,v])=>({scrap:'鉄',cloth:'布',parts:'部',fuel:'燃',gunpowder:'火薬'}[k]||k)+v).join(' ');
   const refs=Object.values(MATERIAL_RECIPES).map(r=>btn(`refine:${r.id}`,`${r.name}+${r.yield} ／ ${costStr(r.cost)}`,!canRefine(s,r.id))).join('');
   const ma=f.meleeArts;
   const arrows=Object.values(ARROW_TYPES).map(ar=>{
    const sel=ma.arrowType===ar.id;
    const cnt=ar.id==='wood'?'∞':(ma.arrows[ar.id]||0);
    const craftBtn=ar.id==='wood'?'':btn(`arrow_craft:${ar.id}`,`${ar.name}+${ar.yield} ／ ${costStr(ar.cost)}`,!Object.entries(ar.cost).every(([k,v])=>(s[k]||0)>=v));
    const selBtn=btn(`arrow_sel:${ar.id}`,`${ar.name}(${cnt})${sel?'✓':''}`,sel||(ar.id!=='wood'&&!(ma.arrows[ar.id]>0)),sel?'sel':'');
    return selBtn+craftBtn;
   }).join('');
   const bps=f.blueprints.owned.length?f.blueprints.owned.map(id=>BLUEPRINT_DEFS[id]?.name||id).join('・'):'未発見（探索・キャンプ制圧・強盗撃破で発見）';
   const nearWb=hasNearbyStructure(f.structures,this.game.pos,'workbench',5);
   body=`<div class="zr-book-cols"><div class="zr-col"><h3>材料精製（段階：${productionStage(f.refinery)}）</h3><div class="zr-grid">${refs}</div><p>設計図：${bps}</p></div><div class="zr-col"><h3>弓矢種＆武器手入れ</h3><div class="zr-grid">${arrows}${btn('sharpen',`武器を研ぐ (耐久${Math.ceil(ma.durability)}%) ／ ${nearWb?'作業台無料':'鉄1'}`,!nearWb&&s.scrap<1)}</div></div></div>`;
  }else if(tab==='build'){
   const costStr=c=>[c.scrap?`鉄${c.scrap}`:'',c.cloth?`布${c.cloth}`:'',c.parts?`部${c.parts}`:'',c.fuel?`燃${c.fuel}`:''].filter(Boolean).join(' ');
   const makeStructBtns=cat=>Object.values(STRUCTURE_DEFS).filter(d=>d.category===cat).map(d=>{
    const ok=canPlaceStructure(f.structures,s,d.id);
    return btn(`struct:${d.id}`,`${d.name} ／ ${costStr(d.cost)}`,!ok);
   }).join('');
   const nearCook=hasNearbyStructure(f.structures,this.game.pos,'cooking_table',5);
   const nearWater=hasNearbyStructure(f.structures,this.game.pos,'water_tank',5);
   const nearBed=hasNearbyStructure(f.structures,this.game.pos,'bed',5);
   const nearWb=hasNearbyStructure(f.structures,this.game.pos,'workbench',5);
   const livingActs=[
    btn('living:cook_meal',`手料理 HP+60・元気UP ／ 布1 薬1`,!nearCook||s.cloth<1||s.meds<1),
    btn('living:drink_water',f.structures.drinkCd>0?`給水 (あと${Math.ceil(f.structures.drinkCd)}秒)`:`給水 HP+20・感染-30%`,!nearWater||f.structures.drinkCd>0),
    btn('living:sleep_bed',f.structures.sleepCd>0?`睡眠 (あと${Math.ceil(f.structures.sleepCd)}秒)`:`寝る HP全回復・感染-25%`,!nearBed||f.structures.sleepCd>0),
    btn('sharpen',`作業台で研ぐ (無料)`,!nearWb),
   ].join('');
   body=`<div class="zr-book-cols"><div class="zr-col"><h3>防御用建築（目の前に設置）</h3><div class="zr-grid">${makeStructBtns('defense')}</div></div><div class="zr-col"><h3>生活クラフト設備（暖炉・調理・作業台・水・寝具）</h3><div class="zr-grid">${makeStructBtns('living')}</div><h3>設備を使う（5m以内）</h3><div class="zr-grid">${livingActs}</div></div></div>`;
  }else if(tab==='gear'){
   const sh=f.shelter, sd=currentShelterDef(sh), nx=nextShelterDef(sh), nearSh=sh.level===0||distance(sh,this.game.pos)<=5;
   const costStr=c=>[c.scrap?`鉄${c.scrap}`:'',c.cloth?`布${c.cloth}`:'',c.parts?`部${c.parts}`:'',c.fuel?`燃${c.fuel}`:''].filter(Boolean).join(' ');
   const upgBtn=nx?btn('shelter_upgrade',`${sh.level===0?'ここに':''}${nx.name}を建築${nx.isBase&&!sd.isBase?'(拠点化)':''} ／ ${costStr(nx.cost)}`,!nearSh||!canUpgradeShelter(sh,s)):'';
   const restBtn=sh.level>0?btn('shelter_rest',sh.restCd>0?`休憩 (あと${Math.ceil(sh.restCd)}秒)`:`休む HP+${sd.restHeal}`,!nearSh||sh.restCd>0):'';
   const build=(id,label)=>{const c=baseCost(b,id);return btn(id,`${label} Lv.${b[id]} ＋　鉄${c.scrap} 布${c.cloth}`,!isOfficialBase(sh)||!can||c.scrap>s.scrap||c.cloth>s.cloth);};
   const baseHtml=isOfficialBase(sh)
    ? `<h3>拠点：${sd.name}（耐久${Math.ceil(b.hp)}/${b.maxHp}・防衛${f.held}回）</h3><div class="zr-grid">${restBtn}${upgBtn}${build('wall','防壁')}${build('infirmary','救護所')}${btn('raid','救援信号 ／ 襲撃開始',!can)}</div>`
    : `<h3>建築 Lv.${sh.level}：${sd.name}${sh.level>0?'（キャンプ・拠点扱いなし）':'（拠点なし）'}</h3><p>${sh.level===0?'好きな場所に焚き火＆寝袋を置けます。Lv.5 前哨基地から拠点扱い。':nearSh?'ここで休憩・増築できます。Lv.5 前哨基地から拠点扱い。':'増築・休憩はキャンプの5m以内で。'}</p><div class="zr-grid">${restBtn}${upgBtn}</div>`;
   body=`<div class="zr-book-cols"><div class="zr-col"><h3>野外装備＆ガジェット</h3><div class="zr-grid">${btn('medkit','手当て HP+35 ／ 布1 薬1',!s.cloth||!s.meds||this.game.hp>=this.game.maxHp)}${btn('plating',`防具 Lv.${s.armor} ＋ ／ 鉄2`,s.scrap<2)}${btn('filter',`ろ過 Lv.${s.filters} ＋ ／ 鉄1 布1`,!s.scrap||!s.cloth)}${btn('gadget:smoke',`煙幕弾 (${s.smokes||0}) ／ 布1 鉄1`,!s.cloth||!s.scrap)}${btn('gadget:suppressor',`サプレッサー +18発 ／ 鉄2 部2`,s.scrap<2||(s.parts||0)<2)}</div></div><div class="zr-col">${baseHtml}</div></div>`;
  }else if(tab==='traps'){
   const items=Object.values(TRAP_DEFS).map(t=>{
    const techOk=canCraftTrap(a,t.id);
    const req=TRAP_TECH_REQ[t.id];
    const lack=!techOk||(s.scrap<t.cost.scrap)||(s.cloth<t.cost.cloth)||((s.parts||0)<t.cost.parts)||f.traps.traps.length>=12;
    const cost=!techOk?`要:${TECH_RECIPES[req].name}`:[t.cost.scrap?`鉄${t.cost.scrap}`:'',t.cost.cloth?`布${t.cost.cloth}`:'',t.cost.parts?`部${t.cost.parts}`:''].filter(Boolean).join(' ');
    return btn(`trap:${t.id}`,`${t.name} ／ ${cost}`,lack);
   }).join('');
   body=`<p>序盤はスパイク・誘引で戦い、技術開発後に電撃コイル・地雷が解放されます。</p><div class="zr-grid">${items}</div>`;
  }else{
   const items=Object.values(VEHICLE_DEFS).map(v=>{
    const techOk=canCraftVehicle(a,v.id);
    const req=VEHICLE_TECH_REQ[v.id];
    const lack=!techOk||(s.scrap<v.cost.scrap)||((s.parts||0)<v.cost.parts)||((s.fuel||0)<v.cost.fuel);
    const cost=!techOk?`要:${TECH_RECIPES[req].name}`:`鉄${v.cost.scrap} 部${v.cost.parts} 燃${v.cost.fuel}`;
    return btn(`vehicle:${v.id}`,`${v.name} ／ ${cost}`,lack);
   }).join('');
   body=`<p>生産ルートを開発するとバイク・戦車・戦闘ヘリをクラフトできます。</p><div class="zr-grid">${items}</div>`;
  }
  this.el('.zr-book').innerHTML=`<div class="zr-book-head"><small>境界街 ／ 探索手帳　生存 ${fmtTime(f.time)}</small>${tabs}</div>${stat}${body}<div class="zr-book-foot"><p>${f.message}</p><div class="zr-actions">${btn('resume','街に戻る')}${btn('hub','工房へ戻る')}</div></div>`;
 },
 end(){
  this.saveGrowth();
  this.game.state='over';this.input.reset();if(document.pointerLockElement===this.canvas)document.exitPointerLock();
  this.bgm.stop(false);this.show('over');
  this.el('.zt-over h2').textContent=this.field.reason||'力尽きた';
  this.el('.zt-res').textContent=`生存 ${fmtTime(this.field.time)} ／ 撃破 ${this.game.kills}（ステルス ${this.field.stealthKills}） ／ 最大コンボ ${this.field.combo.best} ／ 制圧 ${this.field.encounters.completed}`;
 },
 refresh(){
  const f=this.field,g=this.game,s=f.stock;
  const activeEnc=f.encounters.active.find(e=>!e.done);
  const mounted=f.vehicles.vehicles.find(v=>v.id===f.vehicles.mountedId);
  const vTag=mounted?`[${VEHICLE_DEFS[mounted.vehicleId].name} HP${Math.ceil(mounted.hp)}] `:f.inSmoke?'[煙幕隠密] ':f.nearWarmth?'[暖炉回復] ':f.stance==='prone'?'[伏せ] ':f.stance==='crouch'?'[しゃがみ] ':'';
  const comboTag=f.combo.count>1?` ${f.combo.count}CMB`:'';
  const fightTag=f.skirmishCount?` 抗争${f.skirmishCount}`:'';
  const alertTag=f.alertedCount?`警戒${f.alertedCount}`:'隠密';
  this.strip.children[0].textContent=`${vTag}T${currentTier(f.arsenal)} ${fmtTime(f.time)} ${alertTag}${comboTag}${fightTag}　鉄${s.scrap} 布${s.cloth} 部${s.parts||0} 燃${s.fuel||0}`;
  this.strip.children[1].textContent=f.defending?`襲撃中 残り${Math.ceil(f.base.remaining)}秒`:`${activeEnc?activeEnc.name+' '+Math.round(distance(g.pos,activeEnc))+'m':'探索中'} ｜ ${f.message}`;
  const sneakBtn=this.dock.querySelector('[data-field="sneak"]');
  sneakBtn.classList.toggle('on',f.sneaking);
  sneakBtn.textContent=f.stance==='prone'?'伏せ中':f.stance==='crouch'?'しゃがみ':'姿勢:立';
  sneakBtn.hidden=Boolean(mounted);
  const parryBtn=this.dock.querySelector('[data-field="parry"]');
  parryBtn.hidden=Boolean(mounted);
  parryBtn.classList.toggle('on',(f.meleeArts.guardT||0)>0);
  const pebBtn=this.dock.querySelector('[data-field="pebble"]');
  pebBtn.hidden=Boolean(mounted);
  pebBtn.disabled=(f.gadgets.pebbleCd||0)>0;
  const smkBtn=this.dock.querySelector('[data-field="smoke"]');
  smkBtn.hidden=Boolean(mounted);
  smkBtn.textContent=(s.smokes||0)>0?`煙幕(${s.smokes})`:'煙幕';
  const killBtn=this.dock.querySelector('[data-field="stealthkill"]');
  killBtn.hidden=!f.stealthTarget||Boolean(mounted);
  const nearVeh=!mounted&&f.vehicles.vehicles.some(v=>v.hp>0&&distance(v,g.pos)<=4.5);
  const mountBtn=this.dock.querySelector('[data-field="mount"]');
  mountBtn.hidden=!mounted&&!nearVeh;
  mountBtn.textContent=mounted?'降りる':'乗る';
  const isHeli=Boolean(mounted&&mounted.vehicleId==='heli');
  this.dock.querySelector('[data-hold="ascend"]').hidden=!isHeli;
  this.dock.querySelector('[data-hold="descend"]').hidden=!isHeli;
 },
 applyBlast(origin,radius,damage,knockBase=8,cause='blast'){
  const g=this.game;
  const hits=chainExplosion(origin,g.zombies,radius,damage);
  g.fx?.burst?.(g.tmp?.c?.set(origin.x,(origin.y||0)+0.8,origin.z)||{x:origin.x,y:1,z:origin.z},24,{color:0xff7a30,color2:0xffe478,speed:7,up:4,size:0.22,life:0.6,gravity:10});
  g.hud?.boom?.(0.75);g.sfx?.boom?.(0.75);g.shake=Math.max(g.shake||0,0.45);
  alertNoise(g.zombies,origin,STEALTH_CFG.explosionNoiseRadius);
  for(const h of hits){
   if(!h.zombie.alive)continue;
   const kn=Math.max(knockBase*0.5,Math.hypot(h.knockbackX,h.knockbackZ));
   g.hitZombie(h.zombie,h.damage,false,{x:h.knockbackX,y:0.5,z:h.knockbackZ},{x:h.zombie.x,y:1,z:h.zombie.z},{blast:true,cause,knock:kn,launch:{vx:h.knockbackX*1.2,vy:5.5,vz:h.knockbackZ*1.2}});
  }
 },
 loop(now){
  if(!this.alive)return;this.raf=requestAnimationFrame(this.loop);
  const elapsed=Math.max(0,now-this.last);this.last=now;const g=this.game;if(!g||!this.input||!this.scenery)return;
  const dt=Math.min(.05,elapsed/1000);
  if(g.state==='pause'||g.state==='over')return;
  this.meanFrame+=(Math.min(120,elapsed)-this.meanFrame)*.035;

  const f=this.field;
  const mounted=f.vehicles.vehicles.find(v=>v.id===f.vehicles.mountedId);
  const rawInp=this.input.read();
  const inp={...rawInp};
  const buff=comboBuffs(f.combo);
  const aTot=armorTotals(f.armor);

  if(g.state==='play'){
   if(mounted){
    inp.mx=0;inp.my=0;inp.fire=false;inp.melee=false;
   }else{
    if(!hasGun(f.arsenal)){
     if(rawInp.fire)inp.melee=true;
     inp.fire=false;
     inp.aim=false;
    }
    const moveMul=aTot.speedMul*(f.mealSpeedMul||1)*(f.sneaking?(f.stance==='prone'?STEALTH_CFG.proneSpeedMul:STEALTH_CFG.sneakSpeedMul):buff.speedMul);
    inp.mx*=moveMul;inp.my*=moveMul;
    if(f.sneaking&&(rawInp.melee||(!hasGun(f.arsenal)&&rawInp.fire))&&f.stealthTarget){inp.melee=false;this.doStealthKill();}
   }
  }

  g.update(dt,inp);
  if(g.state==='play'&&!mounted&&!hasGun(f.arsenal)&&g.p?.holder)g.p.holder.visible=false;
  this.tickGear(dt);

  if(g.state==='play'){
   stepCombo(f.combo,dt);
   stepMeleeArts(f.meleeArts,dt);

   // 発砲音検知（弓・クロスボウは矢種消費＋超静音、銃はサプレッサー適用）
   const curGun=g.guns?.[g.cur];
   if(curGun&&hasGun(f.arsenal)){
    if(this.lastAmmo!=null&&curGun.ammo<this.lastAmmo){
     const rDef=activeRangedDef(f.arsenal);
     if(rDef?.category==='primitive'){
      const ar=consumeArrow(f.meleeArts);
      if(ar.type==='fire'||ar.type==='shock'){
       // 特殊矢は着弾方向の最寄り敵へ追加効果（炎上・衝撃スタン）
       const fx=-Math.sin(g.yaw), fz=-Math.cos(g.yaw);
       let hitZ=null, bestD=24;
       for(const z of g.zombies){
        if(!z.alive||z.demo)continue;
        const dx=z.x-g.pos.x, dz=z.z-g.pos.z, d=Math.hypot(dx,dz);
        if(d<bestD&&(dx*fx+dz*fz)/Math.max(0.1,d)>0.92){bestD=d;hitZ=z;}
       }
       if(hitZ){
        if(ar.stun>0)hitZ.stagger=Math.max(hitZ.stagger||0,ar.stun);
        if(ar.burnDps>0){hitZ.bleedT=Math.max(hitZ.bleedT||0,ar.burnTime);hitZ.bleedDps=Math.max(hitZ.bleedDps||0,ar.burnDps);}
       }
      }
      alertNoise(g.zombies,g.pos,rDef.silentNoise??4);
     }else{
      const radius=consumeSuppressorShot(f.gadgets).noiseRadius;
      alertNoise(g.zombies,g.pos,radius);
     }
    }
    this.lastAmmo=curGun.ammo;
   }

   // 乗り物ステップ
   if(mounted){
    const keys=this.input.keys;
    const ascend=this.holdAlt.ascend||keys?.has('Space');
    const descend=this.holdAlt.descend||keys?.has('ShiftLeft')||keys?.has('KeyC');
    const vRes=stepVehicle(f.vehicles,{
     mx:rawInp.mx,my:rawInp.my,yaw:g.yaw+Math.PI,fire:rawInp.fire,ascend,descend
    },dt,g.zombies,g.map.half-2);
    if(vRes.active){
     g.pos.set(vRes.pos.x,vRes.pos.y,vRes.pos.z);
     g.vy=0;g.p.root.visible=false;
     const backDist=mounted.vehicleId==='heli'?8.5:mounted.vehicleId==='tank'?6.5:5.2;
     const backH=mounted.vehicleId==='heli'?3.6:mounted.vehicleId==='tank'?3.2:2.4;
     g.camera.position.set(vRes.pos.x+Math.sin(g.yaw)*backDist,vRes.pos.y+backH,vRes.pos.z+Math.cos(g.yaw)*backDist);
     g.camera.lookAt(vRes.pos.x-Math.sin(g.yaw)*10,vRes.pos.y+1.2,vRes.pos.z-Math.cos(g.yaw)*10);
     if(Math.abs(vRes.speed)>3)alertNoise(g.zombies,vRes.pos,STEALTH_CFG.vehicleNoiseRadius);
     for(const rh of vRes.ramHits){
      if(!rh.zombie.alive)continue;
      g.hitZombie(rh.zombie,rh.damage,false,{x:rh.knockbackX,y:0.6,z:rh.knockbackZ},{x:rh.zombie.x,y:1,z:rh.zombie.z},{
       blast:mounted.vehicleId==='tank',cause:'vehicle',knock:Math.hypot(rh.knockbackX,rh.knockbackZ)*1.2,
       launch:{vx:rh.knockbackX*1.3,vy:5.5,vz:rh.knockbackZ*1.3}
      });
      g.sfx?.thud?.();
     }
     if(vRes.shot){
      const s=vRes.shot;
      const dist=Math.min(s.range,s.kind==='cannon'?18:s.kind==='rocket'?16:14);
      const tx=s.x+Math.sin(s.yaw)*dist, tz=s.z+Math.cos(s.yaw)*dist;
      this.applyBlast({x:tx,y:0,z:tz},Math.max(2.2,s.blastRadius),s.damage,s.kind==='cannon'?12:7,'vehicle');
     }
    }
   }else{
    // 本物の関節ポーズ：しゃがみ（前傾＋腰落とし＋膝曲げ）＆伏せ（うつ伏せ匍匐前進）
    const P=g.p, st=f.stance||'stand';
    P.root.scale.set(1,1,1);
    if(st==='crouch'){
     const sw=Math.sin(g.walkPhase)*g.moveAmt;
     P.torso.position.y=0.50+Math.abs(sw)*0.03;
     P.torso.rotation.x=-0.34;
     P.headPivot.rotation.x+=0.30;
     P.legs[0].position.y=0.50;P.legs[1].position.y=0.50;
     P.legs[0].rotation.x=0.58+sw*0.45;P.legs[1].rotation.x=-0.42-sw*0.45;
     if(g.camera.position.y>0.7)g.camera.position.y-=0.42;
    }else if(st==='prone'){
     const crawl=Math.sin(g.walkPhase*1.3)*g.moveAmt;
     P.root.position.y=g.pos.y+0.22;
     P.torso.position.y=0.06;
     P.torso.rotation.x=-Math.PI/2+0.10;
     P.headPivot.rotation.x=Math.PI/2-0.24;
     P.legs[0].position.y=0.06;P.legs[1].position.y=0.06;
     P.legs[0].rotation.x=Math.PI/2-0.12+crawl*0.28;
     P.legs[1].rotation.x=Math.PI/2-0.12-crawl*0.28;
     P.armL.rotation.x=-0.3+crawl*0.45;
     P.armR.rotation.x=-0.3-crawl*0.45;
     if(g.camera.position.y>0.45)g.camera.position.y=Math.max(0.42,g.camera.position.y-1.05);
    }else{
     P.torso.rotation.x=0;
     P.legs[0].position.y=0.74;P.legs[1].position.y=0.74;
    }
   }

   // 罠ステップ
   const trapRes=stepTraps(f.traps,g.zombies,dt);
   for(const h of trapRes.hits){
    if(!h.zombie.alive)continue;
    if(h.stun>0)h.zombie.stagger=Math.max(h.zombie.stagger||0,h.stun);
    if(h.slow)h.zombie.smokeT=Math.max(h.zombie.smokeT||0,0.2);
    if(h.damage>0){
     g.hitZombie(h.zombie,h.damage,false,{x:h.knockbackX||0.1,y:0.4,z:h.knockbackZ||0.1},{x:h.zombie.x,y:0.8,z:h.zombie.z},{
      blast:h.trapId==='mine',cause:h.trapId==='shock'?'shock':h.trapId==='mine'?'blast':'trap',knock:Math.hypot(h.knockbackX||0,h.knockbackZ||0),quiet:h.trapId==='spike'
     });
    }
   }
   for(const d of trapRes.detonated){
    g.fx?.burst?.(g.tmp?.c?.set(d.x,0.6,d.z)||{x:d.x,y:0.6,z:d.z},26,{color:0xff5a2a,color2:0xffe46b,speed:7,up:4,size:0.22,life:0.65,gravity:10});
    g.hud?.boom?.(0.8);g.sfx?.boom?.(0.8);g.shake=Math.max(g.shake||0,0.5);
    alertNoise(g.zombies,d,STEALTH_CFG.explosionNoiseRadius);
   }

   // ガジェットステップ（煙幕＆石ころ誘引）
   const gadRes=stepGadgets(f.gadgets,g.pos,dt);
   f.inSmoke=gadRes.inSmoke;

   // クラン派閥＆人間vsゾンビの鉢合わせ喧嘩
   const fightRes=stepFactionFights(g.zombies,dt);
   f.skirmishCount=fightRes.skirmishCount;
   for(const eng of fightRes.engagements){
    const a=eng.attacker;
    a.yaw=Math.atan2(-eng.dx,-eng.dz);
    if(eng.dist>2.2){
     const sp=(a.speed||2.2)*0.55*dt;
     a.x+=(eng.dx/eng.dist)*sp;
     a.z+=(eng.dz/eng.dist)*sp;
    }
   }
   for(const atk of fightRes.attacks){
    if(!atk.target.alive)continue;
    g.hitZombie(atk.target,atk.damage,false,{x:atk.target.x-atk.attacker.x,y:0.2,z:atk.target.z-atk.attacker.z},{x:atk.target.x,y:1.0,z:atk.target.z},{quiet:true,factionFight:true,knock:0.8});
   }

   // エンカウンターステップ（山賊キャンプ／投下物資／三つ巴）
   const encRes=stepEncounters(f.encounters,{x:g.pos.x,z:g.pos.z,sneaking:f.sneaking},g.zombies,dt);
   for(const cl of encRes.claimed){
    applyLootToStock(f.stock,cl.loot);
    const bp=rollBlueprintDrop(f.blueprints,'camp');
    if(bp.duplicate){f.stock.parts=(f.stock.parts||0)+bp.bonusParts;f.stock.scrap+=bp.bonusScrap;}
    const bpTxt=bp.blueprint?` ＋ ${bp.blueprint.name}`:'';
    f.message=`${cl.name}制圧！ ${cl.loot.label}${bpTxt}`;
    g.hud?.banner?.(`${cl.name} 制圧！`,cl.loot.label+bpTxt);
    this.sfx.pickup?.();
    if(cl.noiseRadius>0)alertNoise(g.zombies,g.pos,cl.noiseRadius);
   }
   if(f.encounters.active.length===0&&f.encounters.cooldown<=0){
    this.spawnNextEncounter();
   }

   // ステルスステップ（煙幕内は視線完全遮断、石ころ／デコイを誘引目標に）
   const baseLineClear=g.nav?.lineClear?(ax,az,bx,bz)=>g.nav.lineClear(ax,0.6,az,bx,0.6,bz):()=>true;
   const lineClear=f.inSmoke?()=>false:baseLineClear;
   const attractTarget=trapRes.attractTarget||gadRes.activeLure;
   const stealthMul=aTot.stealthMul*growthBonuses(f.growth).stealthVisionMul;
   const st=stepStealth(g.zombies,{x:g.pos.x,z:g.pos.z,sneaking:f.sneaking&&!mounted,prone:f.stance==='prone'&&!mounted,stealthMul},dt,{
    forceAlert:f.defending,attractTarget,lineClear
   });
   f.alertedCount=st.alerted;
   f.stealthTarget=!mounted?findStealthTarget(g.zombies,{x:g.pos.x,z:g.pos.z,sneaking:f.sneaking}):null;

   // 防御建築＆生活設備ステップ（壁の押し戻し・有刺鉄線・見張りやぐら・暖炉回復）
   const stRes=stepStructures(f.structures,g.pos,g.zombies,dt);
   f.nearWarmth=stRes.nearWarmth;
   f.mealSpeedMul=stRes.mealSpeedMul;
   if(stRes.warmHeal>0)g.hp=Math.min(g.maxHp,g.hp+stRes.warmHeal);
   if(stRes.warmClean>0)f.stock.infection=Math.max(0,f.stock.infection-stRes.warmClean);
   for(const sh of stRes.enemyHits){
    if(!sh.zombie.alive)continue;
    if(sh.slow)sh.zombie.smokeT=Math.max(sh.zombie.smokeT||0,0.2);
    if(sh.damage>0){
     g.hitZombie(sh.zombie,sh.damage,false,{x:0.1,y:0.2,z:0.1},{x:sh.zombie.x,y:0.9,z:sh.zombie.z},{quiet:true,cause:sh.cause||'trap',knock:0.3});
    }
   }

   // 3Dプロップ同期
   this.props3d?.sync(f.traps,f.vehicles,g.zombies,g.pos,f.sneaking&&!mounted,f.stealthTarget,dt,{
    encounters:f.encounters,gadgets:f.gadgets,structures:f.structures
   });

   // スニーク移動で隠密スキルがじわじわ成長
   if(f.sneaking&&!mounted&&(Math.abs(rawInp.mx)>0.1||Math.abs(rawInp.my)>0.1)){
    const sr=gainXp(f.growth,'stats','stealth',dt*4);
    if(sr.leveledUp){f.growthDirty=true;g.hud?.kill?.(`${sr.label}！`,true);}
   }
   if(f.growthDirty&&!(this.growthSaveAt>now)){this.saveGrowth();this.growthSaveAt=now+5000;}
   stepField(f,g,dt);if(f.reason){this.end();return;}
   g.adaptQuality(elapsed);if(!(this.uiAt>now)){this.refresh();this.uiAt=now+160;}
  }
  this.scenery.update(dt);g.render();
 },
 destroy(){
  if(!this.alive)return;
  this.saveGrowth();
  clearTimeout(this.oriTimer);
  window.removeEventListener('orientationchange',this.onViewportResize);
  window.visualViewport?.removeEventListener('resize',this.onViewportResize);
  window.removeEventListener('pointerup',this.onHoldUp);
  window.removeEventListener('pointercancel',this.onHoldUp);
  window.removeEventListener('keydown',this.onKey);
  this.dock?.removeEventListener('pointerdown',this.onHoldDown);
  this.root.removeEventListener('click',this.click);
  this.restore?.();this.charVisuals?.dispose();this.props3d?.dispose();this.scenery?.dispose();this.landmarks?.dispose();
  original.destroy.call(this);this.container.replaceChildren();if(active===this)active=null;
 }
});}
let active;
export default {prepare(){return Promise.all([original.prepare(),loadCss(new URL('../css/game.css?v=7',import.meta.url).href)]);},init(container,back){active?.destroy();active=createApp();active.mount(container,back);},destroy(){active?.destroy();active=null;}};
