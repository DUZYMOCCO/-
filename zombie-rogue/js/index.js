import original from '../../zombie-tps/js/index.js?v=46';
import {Game} from '../../zombie-tps/js/game.js?v=95';
import {Input} from '../../zombie-tps/js/input.js?v=46';
import {normalizeSave,castShot,meleeDur,makeBoxIndex} from '../../zombie-tps/js/rules.js?v=95';
import {playerColliders,zombieColliders,shotColliders} from '../../zombie-tps/js/map.js?v=46';
import {Sfx} from '../../zombie-tps/js/sfx.js?v=86';
import {AmbientBgmPlayer} from './ambient_bgm.mjs?v=26';
import {createNatureAudio} from './nature_audio.mjs?v=106';
import {nearestWaterSoundSource} from './waterfall.mjs?v=106';
import * as THREE from '../../zombie-tps/vendor/three.module.min.js';
import {loadCss} from '../../common/js/load-css.js';
import {storage} from '../../common/js/storage.js';
import {attachScenery} from './scenery.mjs?v=130';
import {evaluateDayNight,nightStealthMul} from './day_night.mjs?v=2';
import {createField,stepField,act,distance,treatHuman,stepCompanions,CLAN_FRIENDLY_AT} from './field.mjs?v=79';
import {buildMeleeVisuals} from './melee_visuals.mjs?v=85';
import {connectCombat,pickRandomSpawn,applyLootToStock} from './combat.mjs?v=130';
import {baseCost} from './base.mjs';
import {currentShelterDef,nextShelterDef,canUpgradeShelter,isOfficialBase} from './shelter.mjs?v=17';
import {STRUCTURE_DEFS,canPlaceStructure,hasNearbyStructure,stepStructures} from './structures.mjs?v=19';
import {stepChatter} from './chatter.mjs?v=97';
import {findNearbyHouse,stepHouses,interactHouse,canTrade,TRADE_OFFERS} from './houses.mjs?v=40';
import {TECH_RECIPES,MELEE_RECIPES,GUN_RECIPES,TRAP_TECH_REQ,VEHICLE_TECH_REQ,MAX_WEAPON_UPGRADE,currentTier,hasGun,hasTech,canCraftTrap,canCraftVehicle,activeMeleeDef,activeRangedDef,activeLoadout,weaponLevel,weaponQualityBonus,weaponUpgradeMul,weaponUpgradeCost,canUpgradeWeapon} from './arsenal.mjs?v=24';
import {createForgeSession,stepForgeSession,strikeForge} from './forge_rhythm.mjs?v=24';
import {ARMOR_SLOTS,ARMOR_DEFS,armorTotals,stealthRatingOf,formatStealthRating} from './armor.mjs?v=14';
import {createCharVisuals} from './char_visuals.mjs?v=35';
import {triggerMeleeSwing,stepMeleeCombo} from './melee_combos.mjs?v=33';
import {MATERIAL_RECIPES,canRefine,productionStage} from './refinery.mjs?v=10';
import {ARROW_TYPES,consumeArrow,triggerGuard,stepMeleeArts} from './melee_arts.mjs?v=10';
import {BLUEPRINT_DEFS,rollBlueprintDrop,blueprintProgress} from './blueprints.mjs?v=77';
import {STAT_DEFS,MASTERY_DEFS,rankOf,levelProgress,gainXp,growthBonuses,serializeGrowth,createGrowthState,awardMoveGrowth} from './growth.mjs?v=13';
import {TRAP_DEFS,stepTraps} from './traps.mjs?v=4';
import {VEHICLE_DEFS,toggleMount,stepVehicle} from './vehicles.mjs?v=4';
import {chainExplosion} from './monsters.mjs?v=5';
import {STEALTH_CFG,stepStealth,findStealthTarget,alertNoise,isConcealedInTallGrass} from './stealth.mjs?v=105';
import {createStealthFinishState,beginStealthFinish,stepStealthFinish} from './stealth_finish.mjs?v=124';
import {createStealthCameraState,beginStealthCamera,stepStealthCamera,clampStealthCamera} from './stealth_camera.mjs?v=128';
import {ENCOUNTER_IDS,spawnEncounter,stepEncounters} from './encounters.mjs?v=7';
import {throwPebble,deploySmoke,consumeSuppressorShot,stepGadgets} from './gadgets.mjs?v=7';
import {THROWABLE_DEFS,THROWABLE_IDS,activeThrowableId,throwKnife,stepKnives} from './throwing_knife.mjs?v=1';
import {stepFactionFights,CLAN_DEFS,CLAN_IDS} from './factions.mjs?v=7';
import {createProps3D} from './props3d.mjs?v=117';
import {iconSvg} from './craft_icons.mjs?v=57';
import {installRenderProfile} from './render_profile.mjs?v=124';
import {createEnvironmentSurfaces} from './environment_surfaces.mjs?v=120';
import {installActors,meleeVisualProgress,sneakTier} from './actor_scene.mjs?v=129';
import {buildAllRuins} from './ruin_buildings.mjs?v=7';
import {attachRuinFacades} from './ruin_facade.mjs?v=70';
import {attachRoadProps,roadPropColliders} from './road_props.mjs?v=106';
import {attachInteriorProps} from './interior_props.mjs?v=1';
import {registerMap} from '../../zombie-tps/js/map.js?v=46';
import {buildFrontierMap} from './frontier_map.mjs?v=113';
import {attachAbBusShelter} from './ab_bus_shelter.mjs?v=67';
import {attachAbRoadOffice} from './ab_road_office.mjs?v=67';
import {biomeAt} from './world_biomes.mjs?v=1';
import {createOpenWorldNav} from './open_world_nav.mjs?v=95';
// 原作の狭い city ではなく、境界街専用の広大フィールドを使う（zombie-tps は無変更）。
registerMap('frontier', buildFrontierMap);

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
const title='ポストアポカリプスウォーク';
const GROWTH_KEY='zombie_rogue_growth_v1';
const MOVE_GROWTH_KEYS=['normal','sneak'];
const MOVE_XP_CHUNK=2;
const KNIFE_HEIGHT=1.1;
const btn=(id,text,disabled=false,cls='')=>`<button data-field="${id}" ${cls?`class="${cls}"`:''} ${disabled?'disabled':''}>${text}</button>`;
const settings=()=>({...normalizeSave(null),map:'city',autoFire:true});
const fmtTime=s=>{const t=Math.max(0,Math.floor(s||0));return `${String(Math.floor(t/60)).padStart(2,'0')}:${String(t%60).padStart(2,'0')}`;};
function markers(game,sites){
 const group=new THREE.Group(),homeGrp=new THREE.Group(),fire=new THREE.Group(),tent=new THREE.Group(),lean=new THREE.Group(),shack=new THREE.Group(),outpost=new THREE.Group(),bastion=new THREE.Group(),fortress=new THREE.Group(),wall=new THREE.Group(),clinic=new THREE.Group();
 homeGrp.add(fire,tent,lean,shack,outpost,bastion,fortress,wall,clinic);group.add(homeGrp);
 function mesh(parent,geometry,color,x,y,z,ry=0,rx=0){const m=new THREE.Mesh(geometry,new THREE.MeshLambertMaterial({color}));m.position.set(x,y,z);if(ry)m.rotation.y=ry;if(rx)m.rotation.x=rx;parent.add(m);return m;}
 // 遠方の探索ポイントは同形なので、リング・支柱・宝石を3つのInstancedMeshにまとめる。
 const far=[...sites].slice(1);
 if(far.length){
  const markGeo=[new THREE.TorusGeometry(1.25,.095,5,28),new THREE.CylinderGeometry(.06,.12,3.3,5),new THREE.OctahedronGeometry(.5)];
  const markMat=new THREE.MeshLambertMaterial({color:0xffb72c});
  const inst=markGeo.map(g=>new THREE.InstancedMesh(g,markMat,far.length));
  const mtx=new THREE.Matrix4(),q=new THREE.Quaternion(),one=new THREE.Vector3(1,1,1),p=new THREE.Vector3();
  inst.forEach(m=>group.add(m));
  const gy=(x,z)=>game.map?.terrain?game.map.terrain.heightAt(x,z):0;
  far.forEach((s,i)=>{
   const y=gy(s.x,s.z);
   p.set(s.x,y+.18,s.z);q.setFromEuler(new THREE.Euler(Math.PI/2,0,0));mtx.compose(p,q,one);inst[0].setMatrixAt(i,mtx);
   p.set(s.x,y+1.65,s.z);q.identity();mtx.compose(p,q,one);inst[1].setMatrixAt(i,mtx);
   p.set(s.x,y+3.5,s.z);q.setFromEuler(new THREE.Euler(0,Math.PI/4,0));mtx.compose(p,q,one);inst[2].setMatrixAt(i,mtx);
  });
  inst.forEach(m=>{m.instanceMatrix.needsUpdate=true;m.frustumCulled=false;});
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
   if(lv>0&&shelter.x!=null)homeGrp.position.set(shelter.x,game.map?.terrain?game.map.terrain.heightAt(shelter.x,shelter.z):0,shelter.z);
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
// Reuse one warm light at the closest active source, slightly beyond its 18 m throw.
function findCampLight(f,pos){
 let nearest=null,best=24*24;
 function check(x,y,z){
  const d=(x-pos.x)**2+(y-pos.y)**2+(z-pos.z)**2;
  if(d<best){best=d;nearest={x,y,z};}
 }
 for(const st of f.structures.items){
  if(st.kind==='fireplace'&&st.hp>0)check(st.x,.65,st.z);
 }
 const {level,x,z}=f.shelter;
 if(level>0){
  if(level<=3)check(x+1.4,.4,z+1);
  else check(x,1.5,z-1.6);
 }
 for(const h of f.houses.items){
  if(h.kind!=='bandit')check(h.x+Math.sin(h.yaw)*1.65,2,h.z+Math.cos(h.yaw)*1.65);
 }
 // 路傍ランドマーク（北の待合所・南の詰所）の軒下灯。光源は増やさず既存の campLight を共用する。
 for(const b of f.roadsideLandmarks??f.lootBuildings??f.ruins){
  if(b.porchLight)check(b.porchLight.x,b.porchLight.y,b.porchLight.z);
 }
 return nearest;
}
function attachTreasureBoxes(scene,field){
 const body=new THREE.BoxGeometry(.64,.36,.44), latch=new THREE.BoxGeometry(.12,.12,.035);
 const paint=new THREE.MeshStandardMaterial({color:0xc99134,roughness:.85});
 const metal=new THREE.MeshStandardMaterial({color:0x3b3529,roughness:.7});
 const boxes=new Map();
 for(const ruin of field.ruins)for(const p of ruin.loot)if(p.treasure){
  const box=new THREE.Mesh(body,paint), lock=new THREE.Mesh(latch,metal);
  lock.position.set(0,.055,.23);box.add(lock);box.position.set(p.x,p.y+.18,p.z);
  scene.add(box);boxes.set(`${ruin.id}/${p.id}`,box);
 }
 return {
  sync(f){for(const ruin of f.ruins)for(const p of ruin.loot)if(p.treasure){
   const box=boxes.get(`${ruin.id}/${p.id}`);if(box)box.visible=!p.taken;
  }},
  dispose(){for(const box of boxes.values())box.removeFromParent();body.dispose();latch.dispose();paint.dispose();metal.dispose();},
 };
}
/** 落ちている武器（敵の近接武器ドロップ）の描画と同期。拾うと消える。 */
function attachWeaponDrops(scene,THREE,field,terrain=null){
 const {meshes}=buildMeleeVisuals(THREE);
 const group=new THREE.Group();group.name='Weapon drops';scene.add(group);
 const byId=new Map();
 return {
  sync(f){
   const alive=new Set();
   for(const d of f.weaponDrops||[]){
    alive.add(d.id);
    let m=byId.get(d.id);
    if(!m){
     const src=meshes[d.weapon]||meshes.stick;
     m=src.clone();m.visible=true;
     m.rotation.set(0,d.yaw||0,0);
     group.add(m);byId.set(d.id,m);
    }
    m.position.set(d.x,(terrain?terrain.heightAt(d.x,d.z):0)+0.12,d.z);
   }
   for(const [id,m] of [...byId]){
    if(!alive.has(id)){group.remove(m);byId.delete(id);}
   }
  },
  dispose(){group.removeFromParent();byId.clear();},
 };
}
function makeThrowableModel(id){
 const model=new THREE.Group(), spin=new THREE.Group();model.add(spin);
 const metal=new THREE.MeshBasicMaterial({color:0xcbd6de});
 const add=(geo,mat,x=0,y=0)=>{const mesh=new THREE.Mesh(geo,mat);mesh.position.set(x,y,0);spin.add(mesh);};
 const blade=points=>{
  const shape=new THREE.Shape(points.map(([x,y])=>new THREE.Vector2(x,y)));shape.closePath();
  add(new THREE.ExtrudeGeometry(shape,{depth:.025,bevelEnabled:false}),metal);
 };
 if(id==='shuriken'){
  blade([[0,.25],[.06,.06],[.25,0],[.06,-.06],[0,-.25],[-.06,-.06],[-.25,0],[-.06,.06]]);
 }else if(id==='kunai'){
  blade([[0,.29],[.10,.085],[0,-.025],[-.10,.085]]);
  add(new THREE.BoxGeometry(.065,.16,.045),new THREE.MeshBasicMaterial({color:0xb09d7a}),0,-.095);
  add(new THREE.TorusGeometry(.048,.012,5,10),metal,0,-.22);
 }else{
  blade([[-.063,-.07],[.063,-.07],[.058,.12],[-.023,.27],[-.063,.10]]);
  add(new THREE.BoxGeometry(.075,.16,.055),new THREE.MeshBasicMaterial({color:0x65482e}),0,-.14);
 }
 return model;
}
function createApp(){return Object.assign(Object.create(original),{
 persist(){this.bankDirty=false;},updateTitle(){},gearFound(){},tickGear(){},refundToast(){},
 mount(container,back){
  this.container=container;this.onBackToHub=back;this.save=settings();this.alive=true;this.bookMode='bag';this.bookTab='items';this.selectedCraft=null;this.showDetail=false;this.forge=null;this.holdAlt={ascend:false,descend:false};this.lastBiome=null;
  this.lightOn=false;this._lastDayPhase='day';this.stealthFinish=createStealthFinishState();this.stealthCam=createStealthCameraState();
  this.buildDOM();this.updateMeleeBtn();this.root.classList.add('zr');
  this.el('.zt-title').innerHTML=`<section class="zr-panel zr-title"><h1>${title}</h1><div class="zr-actions">${btn('start','探索を始める')}${btn('hub','工房へ戻る')}</div><div class="zt-title-err" role="alert"></div></section><div class="zt-optpanel hidden"></div>`;
  const lock=this.canvas.requestPointerLock?.bind(this.canvas);
  if(lock)this.canvas.requestPointerLock=(...args)=>lock(...args)?.catch(()=>{});
  this.el('.zt-pausescr').innerHTML='<section class="zr-panel zr-book"></section>';
  this.el('.zt-over [data-ui="title"]').outerHTML=btn('hub','工房へ戻る');
  this.el('.zt-retrybtn').outerHTML=btn('retry','再出撃');
  this.root.insertAdjacentHTML('beforeend',
   '<div class="zr-infect-vig" hidden aria-hidden="true"></div>'+
   '<div class="zr-bubbles"><div class="zr-bubble" hidden></div><div class="zr-bubble" hidden></div><div class="zr-bubble" hidden></div></div>'+
   '<div class="zr-strip" hidden><b></b><span></span><div class="zr-vitals-strip"><div class="zr-infect-row"><i class="zr-infect-ico"></i><em class="zr-infect-txt">感染 0%</em><div class="zr-infect-bar"><div class="zr-infect-fill"></div></div></div>'+
   '<div class="zr-hunger-row"><i class="zr-hunger-ico"></i><em class="zr-hunger-txt">満腹 100%</em><div class="zr-hunger-bar"><div class="zr-hunger-fill"></div></div></div></div>'+
   '<div class="zr-strip-btns"><button data-field="bag">バッグ</button><button data-field="craft">クラフト</button></div></div>'+
   '<div class="zr-dock" hidden><button data-field="sneak">スニーク</button><button data-field="light" aria-pressed="false">ライト</button><button data-field="parry">パリィ</button><button data-field="pebble">石ころ</button><button data-field="knife" title="投擲 (Q)" disabled>投擲(0)</button><button data-field="smoke">煙幕</button><button data-field="treat" hidden>治療</button><button data-field="house_act" hidden>家</button><button data-field="stealthkill" class="zr-killbtn" hidden>ステルスキル</button><button data-field="mount" hidden>乗る</button><button data-hold="ascend" hidden>上昇▲</button><button data-hold="descend" hidden>下降▼</button></div>'
  );
  this.bubbleEls=[...this.root.querySelectorAll('.zr-bubble')];this.bubbleVec=new THREE.Vector3();
  this.ruinAmbush=new Set();
  this.strip=this.el('.zr-strip');this.dock=this.el('.zr-dock');
  this.infectVig=this.el('.zr-infect-vig');
  this.infectRow=this.el('.zr-infect-row');
  this.infectTxt=this.el('.zr-infect-txt');
  this.infectFill=this.el('.zr-infect-fill');
  this.hungerRow=this.el('.zr-hunger-row');
  this.hungerTxt=this.el('.zr-hunger-txt');
  this.hungerFill=this.el('.zr-hunger-fill');
  const icoEl=this.el('.zr-infect-ico');if(icoEl)icoEl.innerHTML=iconSvg('infection',12);
  const hicoEl=this.el('.zr-hunger-ico');if(hicoEl)hicoEl.innerHTML=iconSvg('food',12);
  this.infectWarnTier=0;
  this.sfx=new FieldSfx(storage.getSoundMuted());this.bgm=new AmbientBgmPlayer(this.sfx);this.sfx.initBgm(this.bgm);this.natureAudio=createNatureAudio({sfx:this.sfx});
  try{
   const hud=this.makeHud();
   // 原作（zombie-tps）由来のスコアテロップ・子ども向けコメント・ギア/ロボ/おじさんHUDを完全遮断
   const origKill=hud.kill, origBanner=hud.banner;
   hud.kill=(msg,head,opt)=>{if(opt?.zr)origKill?.(msg,head);};
   hud.banner=(a,b,opt)=>{if(opt?.zr)origBanner?.(a,b);};
   hud.gearFound=()=>{};hud.gift=()=>false;
   hud.robot=()=>{};hud.army=()=>{};hud.guest=()=>{};hud.cop=()=>{};hud.drunk=()=>{};hud.oji=()=>{};hud.suit=()=>{};hud.tank=()=>{};
   hud.over=()=>this.end();this.game=new Game(this.canvas,hud,this.sfx,this.save);this.input=new Input(this.touch,this.canvas);this.game.clearSuitInput=()=>this.input.clearSuit();this.applySens();this.onResize();
  // pickMapId は既存IDしか通さないため、生成後に公式の loadMap で広大マップへ差し替える。
  this.game.loadMap?.('frontier');
  // 640m〜2km でも計算量が一定のローカル窓ナビへ差し替える（FlatNav は全域 BFS で重い）。
  try{
   const boxes=this.game.zCol?.boxes||this.game.map?.boxes?.filter(b=>b.collide&&!b.barrier)||[];
   this.game.nav=createOpenWorldNav(boxes,this.game.map?.half??320,{terrain:this.game.map?.terrain});
   this.game.nav.update(this.game.map?.playerStart?.x??0,0,this.game.map?.playerStart?.z??0);
  }catch(e){console.error(e);}
   this.ruins=buildAllRuins();
   // 近接武器ホルダー(mHold)を5.7頭身プレイヤーの右手グローブ中心へ直付けし、常に握ったまま追従させる
   if(this.game.mHold&&this.game.p?.armR){
    this.game.p.armR.add(this.game.mHold);
    this.game.mHold.position.set(-0.046,-0.675,-0.02);
    this.game.mHold.rotation.set(0.2,0,0);
   }
   this.charVisuals=createCharVisuals(THREE);
   this.renderProfile=installRenderProfile(THREE,this.game);
   this.surfaces=createEnvironmentSurfaces(THREE);
   // 路傍ランドマークの意匠バッチはアトラス処理より前に world.meshes へ入れる
   // （当たり判定は構造箱だけ。ナビ・箱数予算は増やさない）。
   this.abBusShelter=attachAbBusShelter(THREE,this.game);
   this.abRoadOffice=attachAbRoadOffice(THREE,this.game);
   this.ruinFacades=attachRuinFacades(THREE,this.game);
   const hasFacade=r=>this.ruinFacades.includes(r.id);
   // 描画用データだけ停電させる。旧蛍光灯の光だまり・照り返しも残さない。
   const lightingRuins=[...this.ruins.map(r=>hasFacade(r)?{...r,lamps:[],openings:r.openings.map(o=>({...o,sunShaft:false}))}:r),...(this.game.map.roadsideLandmarks??[])];
   this.surfaces.applyWorld(this.game.world,this.game.map,{ruins:lightingRuins,useRoadPropsGlb:true});
   this.actors=installActors(THREE,this.game,this.charVisuals,{ruins:lightingRuins});
   this.field=createField(this.game.map,storage.get(GROWTH_KEY,null));this.meanFrame=16.7;this.restore=connectCombat(this.game,()=>this.field,()=>this.meanFrame,Math.random,this.charVisuals);
   this.landmarks=markers(this.game,this.field.sites);this.landmarks.sync(this.field.base,this.field.shelter);
   this.treasureBoxes=attachTreasureBoxes(this.game.scene,this.field);
   this.weaponDrops=attachWeaponDrops(this.game.scene,THREE,this.field,this.game.map?.terrain);
   this.scenery=attachScenery(this.game.scene,THREE,{half:this.game.map.half,map:this.game.map,surfaces:this.surfaces,hasRuinFacade:hasFacade});
   this.roadProps=attachRoadProps(this.game.scene,THREE,this.game.map,{ruins:this.ruins,houses:this.field.houses?.list});
   // 路上プロップ（廃車・自販機・ガードレール・標識）は描画のみでコライダーがなく、
   // 移動・射撃・視線・敵の経路がすべて素通りしていた。配置済みアイテムから箱を足して登録し直す。
   {
     const propBoxes=roadPropColliders(this.roadProps.items,this.game.map?.terrain);
     const shBoxes=(this.game.map?.safehousePlan?.colliders||[]).map((c)=>({...c,collide:true,shot:true,cover:true}));
     if(propBoxes.length||shBoxes.length){
       this.game.map.boxes.push(...propBoxes,...shBoxes);
       this.game.pCol=makeBoxIndex(playerColliders(this.game.map),this.game.map.half);
       this.game.zCol=makeBoxIndex(zombieColliders(this.game.map),this.game.map.half);
       this.game.sCol=shotColliders(this.game.map);
       this.game.camCol=this.game.sCol.filter((b)=>b.maxY>0.6);
       if(this.game.map?.terrain){const T=this.game.map.terrain;this.game.pCol.groundAt=T.heightAt;this.game.pCol.terrainCollide=T.collide;this.game.zCol.groundAt=T.heightAt;this.game.zCol.terrainCollide=T.collide;this.game.sCol.terrainRay=T.rayHit;this.game.camCol.terrainRay=T.rayHit;}
       this.game.nav=createOpenWorldNav(this.game.zCol.boxes,this.game.map.half,{terrain:this.game.map?.terrain});
       this.game.nav.update(this.game.map.playerStart?.x??0,0,this.game.map.playerStart?.z??0);
     }
   }
   this.interiorProps=attachInteriorProps(this.game.scene,THREE,this.ruins.filter(r=>!hasFacade(r)));
   this.props3d=createProps3D(this.game.scene,THREE,this.charVisuals,this.surfaces,this.actors,this.game.map?.terrain);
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
   if(!this.game)return;
   if(this.game.state==='pause'&&this.forge&&e.code==='Space'){e.preventDefault();this.command('forge_strike');return;}
   if(this.game.state!=='play')return;
   if(e.code==='KeyC'||(e.code==='ShiftLeft'&&!this.field.vehicles.mountedId)){this.command('sneak');}
   else if(e.code==='KeyE'){this.command('mount');}
   else if(e.code==='KeyL'&&!e.repeat){this.command('light');}
   else if(e.code==='KeyQ'){
    // 原作の武器切替より先に Q を消費する。
    e.preventDefault();e.stopImmediatePropagation();
    if(!e.repeat)this.command('knife');
   }
   else if(e.code==='KeyG'){this.command('pebble');}
   else if(e.code==='KeyX'){this.command('smoke');}
   else if(e.code==='KeyB'){this.command('parry');}
   else if(e.code==='KeyF'&&this.field.stealthTarget){e.preventDefault();this.command('stealthkill');}
  };
  window.addEventListener('keydown',this.onKey,true);
  this.lastAmmo=null;
  this.last=performance.now();this.loop=this.loop.bind(this);this.raf=requestAnimationFrame(this.loop);
 },
 command(id){
  if(id==='hub'){
   // 探索中の工房ボタンは誤タップでランが終わるため、ポーズ中は二段階確認にする。
   if(this.game?.state==='pause'&&!this.hubConfirm){this.hubConfirm=true;this.book();return;}
   this.hubConfirm=false;this.saveGrowth();this.back();return;
  }
  if(id!=='hub')this.hubConfirm=false;if(id==='start'||id==='retry'){this.restart();return;}
  if(id==='book'){this.forge=null;this.bookMode='bag';this.bookTab='items';this.pause();return;}
  if(id==='bag'||id==='craft'){this.forge=null;this.bookMode=id;this.bookTab=id==='bag'?'items':'weapons';this.selectedCraft=null;this.showDetail=false;this.bagCat=null;this.compSel=null;this.pause();return;}
  if(id.startsWith('comp:')){
   const parts=id.split(':');
   const actName=parts[1];
   if(actName==='back'){this.compSel=null;this.book();return;}
   if(actName==='open'){this.compSel=parts[2];this.book();return;}
   const z=(this.game.zombies||[]).find((e)=>e.companion&&String(e.id)===String(this.compSel));
   if(!z){this.compSel=null;this.book();return;}
   const c=z.companion;
   if(actName==='melee_next'){
    const i=c.bag.indexOf(c.equip.melee);
    c.equip.melee=c.bag[(i+1)%c.bag.length]||c.equip.melee; z.weaponId=c.equip.melee;
   }else if(actName==='bag_equip'){
    const wid=parts[2]; if(c.bag.includes(wid)){c.equip.melee=wid;z.weaponId=wid;}
   }else if(actName==='gun_next'){
    const pool=[null,...(this.field.arsenal.unlockedGuns||[])];
    const i=pool.indexOf(c.equip.gun);
    c.equip.gun=pool[(i+1)%pool.length]??null;
   }else if(actName==='armor_next'){
    const slot=parts[2];
    const pool=[null,...(this.field.armor.unlocked||[]).filter((aid)=>ARMOR_DEFS[aid]?.slot===slot)];
    const i=pool.indexOf(c.equip.armor[slot]);
    c.equip.armor[slot]=pool[(i+1)%pool.length]??null;
   }else if(actName==='give'){
    const key=parts[2];
    if((this.field.stock[key]||0)>=1){this.field.stock[key]--;c.inv[key]=(c.inv[key]||0)+1;}
   }else if(actName==='take'){
    const key=parts[2];
    if((c.inv[key]||0)>=1){c.inv[key]--;this.field.stock[key]=(this.field.stock[key]||0)+1;}
   }
   this.book();return;
  }
  if(id==='resume'){this.forge=null;this.resume();return;}
  if(id==='forge_strike'){
   if(!this.forge||this.forge.done)return;
   const r=strikeForge(this.forge);
   if(r?.judge==='perfect')this.sfx.pickup?.();
   else this.sfx.thud?.();
   if(r?.done){
    const ok=act(this.field,this.game,this.forge.actionId,r.result);
    if(ok){
     this.syncArsenal();this.game.pushHud(true);
     this.field.message=`${this.forge.name}：${r.result.label}`;
    }
   }
   this.book();return;
  }
  if(id==='reset_growth'){
   this.field.growth=createGrowthState();this.field.growthDirty=true;this.saveGrowth();
   this.game.maxHp=100;this.game.hp=Math.min(this.game.hp,100);this.game.pushHud(true);
   this.field.message='成長データを初期化した';this.book();return;
  }
  if(id.startsWith('tab:')){this.bookTab=id.slice(4);this.selectedCraft=null;this.showDetail=false;this.forge=null;this.compSel=null;if(this.bookTab==='items')this.bagCat=null;this.book();return;}
  if(id.startsWith('bagcat:')){this.bagCat=id.slice(7)||null;this.book();return;}
  if(id.startsWith('mode:')){this.bookMode=id.slice(5);this.bookTab=id.slice(5)==='bag'?'items':'weapons';this.selectedCraft=null;this.showDetail=false;this.forge=null;this.book();return;}
  if(id==='toggle_detail'){this.showDetail=!this.showDetail;this.book();return;}
  if(id.startsWith('pick:')){
   const target=id.slice(5);
   if(this.selectedCraft===target){this.command(target);return;}
   this.selectedCraft=target;this.showDetail=false;this.book();return;
  }
  if(id==='light'){
   if(this.game.state!=='play')return;
   this.lightOn=!this.lightOn;this.refresh();return;
  }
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
  if(id==='knife'){this.doThrowKnife();return;}
  if(id==='treat'){
   const z=this.field.koTarget; if(!z)return;
   const res=treatHuman(this.field,this.game,z,Math.random);
   if(res.ok){
    const who=z.displayName||'倒れた人';
    this.field.message=res.joined?`${who}が仲間になった！`
      : res.favorCrossed?`${who}を助けた！ ${res.clanName||''}と友好になった`
      : `${who}を介抱した！`;
    this.sfx.pickup?.();
   }else if(res.message)this.field.message=res.message;
   this.refresh();return;
  }
  if(id==='house_act'){
   const h=this.field.nearbyHouse;
   if(!h||this.game.state!=='play')return;
   const nearbyEnemies=this.game.zombies.filter(z=>z.alive&&!z.demo&&distance(z,h)<12).length;
   const res=interactHouse(this.field.houses,this.field.stock,h.id,nearbyEnemies);
   if(res.ok&&res.openTrade){this.bookMode='trade';this.bookTab='trade';this.selectedCraft=null;this.pause();return;}
   if(res.ok){
    if(res.heal>0)this.game.hp=Math.min(this.game.maxHp,this.game.hp+res.heal);
    if(res.infectReduce>0)this.field.stock.infection=Math.max(0,this.field.stock.infection-res.infectReduce);
    if(res.hungerRestore>0)this.field.stock.hunger=Math.min(100,(this.field.stock.hunger??100)+res.hungerRestore);
    if(res.lootedBandit){
     const bp=rollBlueprintDrop(this.field.blueprints,'camp');
     if(bp.duplicate){this.field.stock.parts=(this.field.stock.parts||0)+bp.bonusParts;this.field.stock.scrap+=bp.bonusScrap;}
    }
    this.sfx.pickup?.();
   }
   if(res.message)this.field.message=res.message;
   this.game.pushHud(true);this.refresh();return;
  }
  if(id==='mount'){
   const res=toggleMount(this.field.vehicles,this.game.pos,4.5);
   if(res.action==='mounted'){
    this.field.stance='stand';this.field.sneaking=false;
    const def=VEHICLE_DEFS[res.vehicle.vehicleId];
    this.field.message=`${def.name}に搭乗！ 群れを薙ぎ倒せ！`;
    this.sfx.swap?.();
   }else if(res.action==='dismounted'){
    this.game.pos.y=this.game.map?.terrain?this.game.map.terrain.heightAt(this.game.pos.x,this.game.pos.z):0;this.game.vy=0;this.game.onGround=true;
    this.field.message='乗り物から降りた';
    this.sfx.swap?.();
   }
   this.refresh();return;
  }
  if(this.game.state!=='pause')return;
  if(id.startsWith('upgrade:')){
   const wid=id.slice(8);
   if(!canUpgradeWeapon(this.field.arsenal,this.field.stock,wid))return;
   const rec=MELEE_RECIPES[wid]||GUN_RECIPES[wid];
   const ic=GUN_RECIPES[wid]?`gun:${wid}`:wid;
   this.forge=createForgeSession(id,rec?.name||wid,ic);
   this.book();return;
  }
  if(id.startsWith('refine:')){
   const rid=id.slice(7);
   if(!canRefine(this.field.stock,rid))return;
   const rec=MATERIAL_RECIPES[rid];
   this.forge=createForgeSession(id,rec?.name||rid,rid);
   this.book();return;
  }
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
   if(id.startsWith('throw_craft:')){const d=THROWABLE_DEFS[id.slice(12)];this.field.message=`${d.name}を${d.yield}本作成・装備した！`;this.book();return;}
   if(id.startsWith('throw_sel:')){this.field.message=`${THROWABLE_DEFS[id.slice(10)].name}を装備した！`;this.book();return;}
   if(id.startsWith('arrow_craft:')){const a=ARROW_TYPES[id.slice(12)];this.field.message=`${a.name}をクラフトした！`;this.book();return;}
   if(id.startsWith('arrow_sel:')){const a=ARROW_TYPES[id.slice(10)];this.field.message=`矢種を${a.name}に切り替えた`;this.book();return;}
   if(id==='sharpen'){this.field.message=hasNearbyStructure(this.field.structures,this.game.pos,'workbench',5)?'作業台で武器を無料で研いだ！ 35秒間 物理ダメージ1.3倍！':'武器を研いだ！ 30秒間 物理ダメージ1.3倍！';this.book();return;}
   if(id.startsWith('struct:')){const st=STRUCTURE_DEFS[id.slice(7)];this.field.message=`${st.name}を建てた！`;this.resume();return;}
   if(id.startsWith('trade:')){this.sfx.pickup?.();this.book();return;}
   if(id.startsWith('living:')){this.book();return;}
   if(id==='use_meds'||id==='eat_food'||id==='medkit'){this.sfx.pickup?.();this.book();return;}
   if(id.startsWith('melee:')){this.field.message=`${MELEE_RECIPES[id.slice(6)].name}を装備した！`;this.book();return;}
   if(id.startsWith('gun:')){this.field.message=`${GUN_RECIPES[id.slice(4)].name}を装備した！`;this.book();return;}
   if(id.startsWith('upgrade:')){
    const wid=id.slice(8), rec=MELEE_RECIPES[wid]||GUN_RECIPES[wid], lv=weaponLevel(this.field.arsenal,wid);
    this.sfx.pickup?.();
    this.field.message=`${rec?.name||wid} を +${lv} に強化した！`;
    this.book();return;
   }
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
 doThrowKnife(){
  const g=this.game,f=this.field;
  if(g?.state!=='play'||f.vehicles.mountedId)return;
  const dir={x:-Math.sin(g.yaw),y:0,z:-Math.cos(g.yaw)};
  const lineClear=(ax,ay,az,bx,by,bz)=>{
   const dx=bx-ax,dy=by-ay,dz=bz-az,dist=Math.hypot(dx,dy,dz);
   return !dist||castShot(ax,ay,az,dx/dist,dy/dist,dz/dist,[],g.sCol,dist).kind==='none';
  };
  const res=throwKnife(f.knives,f.stock,g.pos,dir,g.zombies,{
   lineClear:(ax,ay,az,bx,by,bz)=>lineClear(ax,ay+KNIFE_HEIGHT,az,bx,by+KNIFE_HEIGHT,bz),
  });
  if(!res)return;
  this.syncKnifeFlight();
  if(res.hit){
   const {target,damage,stealthKill,to,knock,bleed}=res;
   const impact={x:to.x,y:to.y+KNIFE_HEIGHT,z:to.z};
   // 共通エンジンは命中位置、次にノックバック方向を受け取る。
   const killed=g.hitZombie(target,damage,stealthKill,impact,dir,{cause:'throw',knock,quiet:true});
   if(bleed&&target.alive){
    target.bleedT=Math.max(target.bleedT||0,bleed.time);
    target.bleedDps=Math.max(target.bleedDps||0,bleed.dps);
   }
   if(stealthKill&&killed){
    g.hud?.banner?.('遠距離暗殺！',target.displayName||'敵',{zr:true});
    f.stealthKills++;
    gainXp(f.growth,'stats','stealth',48);
    gainXp(f.growth,'masteries','blade',24);
   }else{
    gainXp(f.growth,'masteries','blade',14);
    alertNoise(g.zombies,impact,res.noiseRadius);
   }
   f.growthDirty=true;
  }
  this.refresh();
 },
 syncKnifeFlight(){
  const flights=this.field.knives.flights;
  if(!this.knifeFlightMeshes&&!flights.length)return;
  const meshes=this.knifeFlightMeshes??=new Map();
  for(const [flight,mesh] of meshes){
   if(!flights.includes(flight)){mesh.removeFromParent();meshes.delete(flight);}
  }
  for(const flight of flights){
   if(flight.duration<=0)continue;
   let mesh=meshes.get(flight);
   if(!mesh){
    const models=this.knifeModels??=new Map();
    if(!models.has(flight.id))models.set(flight.id,makeThrowableModel(flight.id));
    mesh=models.get(flight.id).clone();
    meshes.set(flight,mesh);this.game.scene.add(mesh);
   }
   const {from,to,elapsed,duration,id}=flight,t=elapsed/duration;
   mesh.position.set(from.x+(to.x-from.x)*t,from.y+(to.y-from.y)*t+KNIFE_HEIGHT,from.z+(to.z-from.z)*t);
   mesh.rotation.set(0,Math.atan2(to.x-from.x,to.z-from.z),0);
   mesh.children[0].rotation.set(id==='shuriken'?-Math.PI/2:Math.PI/2+elapsed*15,0,id==='shuriken'?elapsed*30:0);
  }
 },
 doStealthKill(){
  if(!this.game||this.game.state!=='play'||this.field.vehicles.mountedId)return;
  // 進行中の暗殺モーションは中断・重複させない
  if(this.stealthFinish?.active)return;
  const target=findStealthTarget(this.game.zombies,{x:this.game.pos.x,z:this.game.pos.z,sneaking:this.field.sneaking});
  if(!target)return;
  const g=this.game;
  const dx=target.x-g.pos.x, dz=target.z-g.pos.z, dist=Math.hypot(dx,dz);
  // 旧単体フォールバックは廃止済み。常に新ペア同期5本から選出し、壁がない場合のみ 0.58m へ踏み込む。
  const ux=dist>1e-5?dx/dist:0, uz=dist>1e-5?dz/dist:0;
  const needStep=dist>0.62;
  const stepClear=!needStep||!g.sCol
   ||castShot(g.pos.x,(g.pos.y||0)+0.9,g.pos.z,ux,0,uz,[],g.sCol,(dist-0.58)+0.25).kind==='none';
  const fin=beginStealthFinish(this.stealthFinish,target,this.field.arsenal.melee||'stick',Math.random);
  if(!fin)return;
  if(fin.pairedPose&&needStep&&stepClear){
   g.pos.x=target.x-ux*0.58;
   g.pos.z=target.z-uz*0.58;
   const stepY=g.pCol?.groundAt?g.pCol.groundAt(g.pos.x,g.pos.z):(target.y||0);
   if(Number.isFinite(stepY))g.pos.y=stepY;
   if(g.p?.root)g.p.root.position.set(g.pos.x,g.pos.y||0,g.pos.z);
  }
  // モーション中は対象をその場に留める（ヒット確定までは生きている）
  target.stagger=Math.max(target.stagger||0,fin.duration+0.2);
  target.smokeT=Math.max(target.smokeT||0,fin.duration+0.2);
  // プレイヤーを対象の方向へ向ける（前方向 = (-sin(yaw), -cos(yaw))）
  g.yaw=Math.atan2(-(target.x-g.pos.x),-(target.z-g.pos.z));
  if(fin.pairedPose)g.yawT=g.yaw;
  this._finishOrigin={x:g.pos.x,y:g.pos.y||0,z:g.pos.z,yaw:g.yaw};
  this.stealthCam??=createStealthCameraState();
  beginStealthCamera(this.stealthCam,{anchor:{x:(g.pos.x+target.x)/2,y:((g.pos.y||0)+(target.y||0))/2+1.05,z:(g.pos.z+target.z)/2},yaw:g.yaw,hitAt:fin.hitAt,duration:fin.duration,rng:Math.random});
  if(fin.hideWeapon)this.sfx.thud?.();
  else this.sfx.swish?.(this.field.arsenal.melee==='katana'?'katana':'bat');
  this.refresh();
 },
 syncArsenal(){
  if(!this.game||!this.field?.arsenal)return;
  const g=this.game, a=this.field.arsenal, mDef=activeMeleeDef(a);
  this.save.melee=mDef.engineId; g.settings.melee=mDef.engineId;
  g.refreshMelee?.();
  if(g.mW){
   if(!g._baseMeleeDmg)g._baseMeleeDmg={};
   if(g._baseMeleeDmg[mDef.engineId]==null)g._baseMeleeDmg[mDef.engineId]=g.mW.dmg;
   const baseDmg=g._baseMeleeDmg[mDef.engineId];
   const mul=mDef.dmgScale*weaponUpgradeMul(a,mDef.id);
   const precision=mDef.id==='bat'||mDef.id==='katana';
      g.mW={...g.mW,dmg:Math.max(6,Math.round(baseDmg*mul)),bleed:mDef.id==='stick'?null:g.mW.bleed,
       precision,...(precision?{combo:3,comboWin:.36}:null)};
  }
  const armed=hasGun(a);
  this.save.autoFire=armed; g.settings.autoFire=armed;
  this.root.classList.toggle('zr-unarmed',!armed);
  const mLv=weaponLevel(a,mDef.id);
  const ml=this.el('.zt-mlbl'); if(ml)ml.textContent=mLv>0?`${mDef.name} +${mLv}`:mDef.name;
  if(armed){
   const lo=activeLoadout(a);
   g.loadout=lo;
   const rDef=activeRangedDef(a);
   const target=rDef?.engineId&&lo.includes(rDef.engineId)?rDef.engineId:lo[0];
   if(target&&g.guns?.[target]){
    const gunObj=g.guns[target];
    if(!gunObj._origW)gunObj._origW=gunObj.w;
    const scale=(rDef?.dmgScale??1)*weaponUpgradeMul(a,rDef?.id);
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
  this.actors?.setPlayerArmor(this.field.armor.equipped);
 },
 restart(){
  this.saveGrowth();
  this.save=settings();this.game.settings=this.save;this.field=createField(this.game.map,storage.get(GROWTH_KEY,null));this.restore?.reset?.();
  this.treasureBoxes?.sync(this.field);
  this.landmarks.sync(this.field.base,this.field.shelter);this.runBank=0;this.lastAmmo=null;this.infectWarnTier=0;this.holdAlt.ascend=this.holdAlt.descend=false;
  this._movePrev=null;this._moveDistAcc={normal:0,sneak:0};
  this.lightOn=false;this._lastDayPhase='day';
  // 暗殺モーションが戦闘をまたいで残らないよう初期化する
  this.stealthFinish=createStealthFinishState();
  this.stealthCam=createStealthCameraState();
  this.syncKnifeFlight();
  this.lastBiome=null;
  this.input.reset();this.game.startGame();
  // 原作の自動配置ロボ・仲間・パワードスーツ・戦車・古いドロップ箱を完全撤去
  this.game.endRobot?.();this.game.endArmy?.();this.game.endGuests?.();this.game.endSuit?.();this.game.endTank?.();
  if(this.game.pickups?.length){for(const pu of this.game.pickups)this.game.releasePickup?.(pu);this.game.pickups.length=0;}
  if(this.game.gearDrops?.length){for(const gd of this.game.gearDrops)this.game.releaseGear?.(gd);this.game.gearDrops.length=0;}
  this.el('.zt-feed')?.replaceChildren();
  this.syncArmor();this.game.hp=this.game.maxHp;
  this.syncArsenal();this.spawnNextEncounter();
  this.bgm.resume();this.last=performance.now();this.refresh();
 },
 show(which){
  original.show.call(this,which);
  if(this.strip)this.strip.hidden=which!=='play';
  if(this.dock)this.dock.hidden=which!=='play';
  if(this.infectVig)this.infectVig.hidden=which!=='play';
  if(which!=='play'&&this.bubbleEls)for(const el of this.bubbleEls)el.hidden=true;
  if(which==='pause')this.book();
 },
 book(){
  // ポーズ中でも上部ストリップ（資源・感染・満腹）が古い値のまま残らないように更新する
  if(this.strip)this.refresh();
  const f=this.field,b=f.base,s=f.stock,a=f.arsenal,home=distance(f.sites[0],this.game.pos)<=4,can=home&&!f.defending;
  const mode=this.bookMode||'bag';
  let tab=this.bookTab||(mode==='bag'?'items':'weapons');
  // モードとタブの不整合を吸収（前回のタブが別モードのものだった場合）
  const BAG_TABS=['items','equip','status'];
  const CRAFT_TABS=['weapons','armor','build','refine','gear','traps','vehicles'];
  if(mode==='bag'&&!BAG_TABS.includes(tab))tab='items';
  if(mode==='craft'&&!CRAFT_TABS.includes(tab)&&tab!=='trade')tab='weapons';
  if(mode==='trade')tab='trade';
  this.bookTab=tab;
  const tabBtn=(t,ic,titleTxt)=>`<button data-field="tab:${t}" title="${titleTxt}" class="${tab===t?'sel':''}">${iconSvg(ic,16)}<span>${titleTxt}</span></button>`;
  const tabs=mode==='bag'
   ?`<div class="zr-tabs">${tabBtn('items','bag','アイテム')}${tabBtn('equip','katana','装備')}${tabBtn('status','growth','ステータス')}</div>`
   :mode==='trade'
   ?`<div class="zr-tabs">${tabBtn('trade','cloth','売店')}</div>`
   :`<div class="zr-tabs">${tabBtn('weapons','katana','武器')}${tabBtn('armor','body','防具')}${tabBtn('build','workbench','建築')}${tabBtn('refine','gunpowder','精製')}${tabBtn('gear','shelter','拠点')}${tabBtn('traps','mine','罠')}${tabBtn('vehicles','bike','乗物')}</div>`;
  const head=mode==='bag'
   ?`<div class="zr-book-title"><b>🎒 バッグ</b>${btn('mode:craft','🔨 クラフトへ','',"zr-switch-btn")}</div>`
   :mode==='craft'
   ?`<div class="zr-book-title"><b>🔨 クラフト</b>${btn('mode:bag','🎒 バッグへ','',"zr-switch-btn")}</div>`
   :`<div class="zr-book-title"><b>🧺 行商人</b>${btn('mode:craft','🔨 クラフトへ','',"zr-switch-btn")}</div>`;
  const invKeys=['scrap','cloth','meds','food','parts','fuel','gunpowder','steel','spring','explosive'];
  const inv=`<div class="zr-inv">${invKeys.map(k=>`<span class="zr-inv-chip" title="${k}">${iconSvg(k,15)}<b>${s[k]||0}</b></span>`).join('')}</div>`;

  // 隠密性の色分け：プラス（見つかりにくい）＝緑、マイナス（重装ペナルティ）＝赤橙
  const stealthTone=mul=>stealthRatingOf(mul)>=0?'zr-st-good':'zr-st-bad';
  const stealthTag=mul=>`<span class="zr-st ${stealthTone(mul)}">隠密 ${formatStealthRating(mul)}</span>`;
  const stealthChip=at=>`<span class="zr-inv-chip">${iconSvg('cloak',14)}<span class="${stealthTone(at.stealthMul)}">隠密 ${formatStealthRating(at.stealthMul)}</span></span>`;

  const renderMc=(items,statChips='')=>{
   const rows=items.map(it=>{
    const cls=['zr-row-card',it.eq?'eq':it.can?'can':'dim'].filter(Boolean).join(' ');
    const badge=it.badge?`<i>${it.badge}</i>`:'';
    const costs=Object.entries(it.cost||{}).filter(([,v])=>v>0).map(([k,v])=>{
     const have=s[k]||0, ok=have>=v;
     return `<span class="zr-cost-chip ${ok?'ok':'ng'}">${iconSvg(k,13)}${have}/${v}</span>`;
    }).join('');
    const descHtml=it.desc?`<div class="zr-row-desc">${it.desc}</div>`:'';
    return `<div class="${cls}"><div class="zr-row-ico">${badge}${iconSvg(it.icon||it.id,32)}</div><div class="zr-row-body"><div class="zr-row-name">${it.name}</div>${descHtml}${costs?`<div class="zr-cost-row">${costs}</div>`:''}</div><div class="zr-row-act">${btn(it.id,it.btnLabel||'作成',!it.can,'zr-craft-btn')}</div></div>`;
   }).join('');
   return `${statChips?`<div class="zr-inv">${statChips}</div>`:''}<div class="zr-mc-list">${rows}</div>`;
  };

  let body='';
  if(this.forge){
   const fg=this.forge;
   const beats=[0,1,2].map(i=>`<i class="${fg.hits[i]||''}"></i>`).join('');
   const resTxt=fg.done?fg.result.label:`${fg.hits.length}/${fg.beats}`;
   body=`<div class="zr-forge"><div class="zr-mc-head"><div class="zr-mc-icon">${iconSvg(fg.icon,40)}</div><b>${fg.name}</b></div><div class="zr-forge-beats">${beats}</div><div class="zr-forge-bar"><div class="zr-forge-great"></div><div class="zr-forge-perf"></div><div class="zr-forge-cur" style="left:${(fg.pos*100).toFixed(1)}%"></div></div><div class="zr-forge-res">${resTxt}</div>${fg.done?'':btn('forge_strike','叩く！',false,'zr-forge-btn')}</div>`;
   this.el('.zr-book').innerHTML=`${head}<div class="zr-book-head">${tabs}</div>${inv}${body}`;
   return;
  }
  if(tab==='weapons'){
   const items=THROWABLE_IDS.map(id=>{
    const d=THROWABLE_DEFS[id];
    return {id:`throw_craft:${id}`,icon:id,name:`${d.name} ×${d.yield}`,desc:d.desc,
     badge:`${s[d.stockKey]}`,cost:d.cost,can:Object.entries(d.cost).every(([key,n])=>s[key]>=n)};
   });
   for(const tc of Object.values(TECH_RECIPES)){
    const done=hasTech(a,tc.id), reqOk=!tc.reqTech||hasTech(a,tc.reqTech);
    const affordable=Object.entries(tc.cost).every(([k,v])=>(s[k]||0)>=v);
    items.push({id:`tech:${tc.id}`,icon:'tech',name:tc.name,badge:done?'✓':!reqOk?'🔒':`T${tc.tier}`,desc:tc.desc,cost:done?{}:tc.cost,can:!done&&reqOk&&affordable,eq:done,btnLabel:done?'✓':'開発'});
   }
   for(const m of Object.values(MELEE_RECIPES)){
    const owned=a.unlockedMelee.includes(m.id), eq=a.melee===m.id, techOk=!m.reqTech||hasTech(a,m.reqTech);
    const lv=weaponLevel(a,m.id), upCost=weaponUpgradeCost(a,m.id), canUp=canUpgradeWeapon(a,s,m.id);
    const affordable=Object.entries(m.cost).every(([k,v])=>(s[k]||0)>=v);
    const nameStr=lv>0?`${m.name} +${lv}`:m.name;
    const mulStr=`×${weaponUpgradeMul(a,m.id).toFixed(2)}`;
    if(eq){
     items.push({id:`upgrade:${m.id}`,icon:m.id,name:nameStr,badge:lv>0?`+${lv}`:'E',desc:`${m.desc||''}（威力${mulStr} / 最大+${MAX_WEAPON_UPGRADE}）`,cost:upCost||{},can:canUp,eq:true,btnLabel:lv>=MAX_WEAPON_UPGRADE?'MAX':`強化 → +${lv+1}`});
    }else{
     items.push({id:`melee:${m.id}`,icon:m.id,name:nameStr,badge:owned?(lv>0?`+${lv}`:'✓'):!techOk?'🔒':`T${m.tier}`,desc:`${m.desc||`近接 Tier ${m.tier}`}（威力${mulStr}）`,cost:owned?{}:m.cost,can:owned||(techOk&&affordable),eq:false,btnLabel:owned?'装備':'作成'});
    }
   }
   for(const gn of Object.values(GUN_RECIPES)){
    const owned=a.unlockedGuns.includes(gn.id), eq=a.equippedGun===gn.id, techOk=!gn.reqTech||hasTech(a,gn.reqTech);
    const lv=weaponLevel(a,gn.id), upCost=weaponUpgradeCost(a,gn.id), canUp=canUpgradeWeapon(a,s,gn.id);
    const affordable=Object.entries(gn.cost).every(([k,v])=>(s[k]||0)>=v);
    const nameStr=lv>0?`${gn.name} +${lv}`:gn.name;
    const mulStr=`×${weaponUpgradeMul(a,gn.id).toFixed(2)}`;
    if(eq){
     items.push({id:`upgrade:${gn.id}`,icon:`gun:${gn.id}`,name:nameStr,badge:lv>0?`+${lv}`:'E',desc:`遠距離 Tier ${gn.tier}（威力${mulStr} / 最大+${MAX_WEAPON_UPGRADE}）`,cost:upCost||{},can:canUp,eq:true,btnLabel:lv>=MAX_WEAPON_UPGRADE?'MAX':`強化 → +${lv+1}`});
    }else{
     items.push({id:`gun:${gn.id}`,icon:`gun:${gn.id}`,name:nameStr,badge:owned?(lv>0?`+${lv}`:'✓'):!techOk?'🔒':`T${gn.tier}`,desc:`遠距離 Tier ${gn.tier}（威力${mulStr}）`,cost:owned?{}:gn.cost,can:owned||(techOk&&affordable),eq:false,btnLabel:owned?'装備':'作成'});
    }
   }
   body=renderMc(items);
  }else if(tab==='armor'){
   const at=armorTotals(f.armor), eq=f.armor.equipped, unl=f.armor.unlocked;
   const slotNames={head:'頭',body:'胴',cloak:'マント',legs:'脚'};
   const items=Object.values(ARMOR_DEFS).map(d=>{
    const owned=unl.includes(d.id), wearing=eq[d.slot]===d.id, techOk=!d.reqTech||hasTech(a,d.reqTech);
    const affordable=Object.entries(d.cost).every(([k,v])=>(s[k]||0)>=v);
    const statDesc=`${slotNames[d.slot]} ｜ 防+${d.defense}${d.hpBonus?` HP+${d.hpBonus}`:''} ${stealthTag(d.stealthMul)}`;
    return {id:`armor:${d.id}`,icon:d.slot,name:d.name,badge:wearing?'E':owned?'✓':!techOk?'🔒':`T${d.tier}`,desc:statDesc,cost:owned?{}:d.cost,can:!wearing&&(owned||(techOk&&affordable)),eq:wearing,btnLabel:wearing?'E':owned?'装備':'作成'};
   });
   const chips=`<span class="zr-inv-chip">${iconSvg('body',14)}防+${at.defense}</span><span class="zr-inv-chip">${iconSvg('meds',14)}HP+${at.hpBonus}</span>${stealthChip(at)}`;
   body=renderMc(items,chips);
  }else if(tab==='build'){
   const nearCook=hasNearbyStructure(f.structures,this.game.pos,'cooking_table',5);
   const nearWater=hasNearbyStructure(f.structures,this.game.pos,'water_tank',5);
   const nearBed=hasNearbyStructure(f.structures,this.game.pos,'bed',5);
   const nearWb=hasNearbyStructure(f.structures,this.game.pos,'workbench',5);
   const structDesc={
    wood_fence:'敵を押し戻す木柵（HP60）',
    barbed_fence:'押し戻し＋接触トゲダメージ＆減速（HP110）',
    sandbag:'高耐久の土嚢バリケード（HP150）',
    steel_wall:'群れを止める鉄壁（HP280）',
    watchtower:'半径14mの敵を自動牽制射撃（HP220）',
    fireplace:'5m以内で毎秒HP回復＆感染浄化',
    cooking_table:'5m以内で手料理（HP+60・60秒速度UP）',
    workbench:'5m以内で武器研ぎ無料＆35秒持続',
    water_tank:'5m以内で給水（HP+20・感染-30%）',
    bed:'5m以内で睡眠（HP全回復・感染-25%）',
   };
   const items=[
    ...Object.values(STRUCTURE_DEFS).map(d=>({
     id:`struct:${d.id}`,icon:d.id,name:d.name,badge:'',desc:structDesc[d.id]||'',cost:d.cost,can:canPlaceStructure(f.structures,s,d.id),eq:false,btnLabel:'設置'
    })),
    {id:'living:cook_meal',icon:'cook_meal',name:'手料理',badge:nearCook?'':'🔒',desc:'調理台5m以内：HP+60・感染-15%・60秒速度UP',cost:{cloth:1,meds:1},can:nearCook&&s.cloth>=1&&s.meds>=1,eq:false,btnLabel:'調理'},
    {id:'living:drink_water',icon:'drink_water',name:'給水',badge:nearWater?'':'🔒',desc:'雨水タンク5m以内：HP+20・感染-30%',cost:{},can:nearWater&&!(f.structures.drinkCd>0),eq:false,btnLabel:f.structures.drinkCd>0?`${Math.ceil(f.structures.drinkCd)}s`:'飲む'},
    {id:'living:sleep_bed',icon:'sleep_bed',name:'睡眠',badge:nearBed?'':'🔒',desc:'簡易ベッド5m以内：HP全回復・感染-25%',cost:{},can:nearBed&&!(f.structures.sleepCd>0),eq:false,btnLabel:f.structures.sleepCd>0?`${Math.ceil(f.structures.sleepCd)}s`:'寝る'},
    {id:'sharpen',icon:'sharpen',name:'武器研ぎ',badge:nearWb?'0':'1',desc:nearWb?'作業台5m以内：無料で35秒1.3倍':'耐久全回復＆30秒物理1.3倍',cost:nearWb?{}:{scrap:1},can:nearWb||s.scrap>=1,eq:false,btnLabel:'研ぐ'},
   ];
   body=renderMc(items,`<span class="zr-inv-chip">${iconSvg('workbench',14)}${f.structures.items.length}/24</span>`);
  }else if(tab==='refine'){
   const ma=f.meleeArts;
   const nearWb=hasNearbyStructure(f.structures,this.game.pos,'workbench',5);
   const items=[
    ...Object.values(MATERIAL_RECIPES).map(r=>({
     id:`refine:${r.id}`,icon:r.id,name:r.name,badge:`+${r.yield}`,desc:`精製素材（所持 ${s[r.id]||0}）`,cost:r.cost,can:canRefine(s,r.id),eq:false,btnLabel:'精製'
    })),
    ...Object.values(ARROW_TYPES).filter(ar=>ar.id!=='wood').map(ar=>({
     id:`arrow_craft:${ar.id}`,icon:`arrow_${ar.id}`,name:ar.name,badge:`+${ar.yield}`,desc:`弓・クロスボウ用特殊矢`,cost:ar.cost,can:Object.entries(ar.cost).every(([k,v])=>(s[k]||0)>=v),eq:false,btnLabel:'作成'
    })),
    ...Object.values(ARROW_TYPES).map(ar=>{
     const selA=ma.arrowType===ar.id, cnt=ar.id==='wood'?'∞':(ma.arrows[ar.id]||0);
     return {id:`arrow_sel:${ar.id}`,icon:`arrow_${ar.id}`,name:ar.name,badge:selA?'E':`${cnt}`,desc:'装填する矢種を切り替え',cost:{},can:!selA&&(ar.id==='wood'||(ma.arrows[ar.id]>0)),eq:selA,btnLabel:selA?'E':'装填'};
    }),
    {id:'sharpen',icon:'sharpen',name:'武器研ぎ',badge:`${Math.ceil(ma.durability)}%`,desc:nearWb?'作業台効果で無料！ 35秒1.3倍':'30秒物理1.3倍',cost:nearWb?{}:{scrap:1},can:nearWb||s.scrap>=1,eq:false,btnLabel:'研ぐ'},
   ];
   body=renderMc(items);
  }else if(tab==='gear'){
   const sh=f.shelter, sd=currentShelterDef(sh), nx=nextShelterDef(sh), nearSh=sh.level===0||distance(sh,this.game.pos)<=5;
   const cWall=baseCost(b,'wall'), cInf=baseCost(b,'infirmary');
   const items=[
    {id:'plating',icon:'plating',name:'防具補強',badge:`${s.armor}`,desc:'基礎防御を強化',cost:{scrap:2},can:s.scrap>=2,eq:false,btnLabel:'強化'},
    {id:'filter',icon:'filter',name:'ろ過器',badge:`${s.filters}`,desc:'感染の進行を抑え浄化',cost:{scrap:1,cloth:1},can:s.scrap>=1&&s.cloth>=1,eq:false,btnLabel:'交換'},
    {id:'gadget:smoke',icon:'smoke',name:'煙幕弾',badge:`${s.smokes||0}`,desc:'敵の視界を遮る煙幕',cost:{scrap:1,cloth:1},can:s.scrap>=1&&s.cloth>=1,eq:false,btnLabel:'作成'},
    {id:'gadget:suppressor',icon:'suppressor',name:'消音器',badge:'+18',desc:'銃声を抑えるサプレッサー',cost:{scrap:2,parts:2},can:s.scrap>=2&&(s.parts||0)>=2,eq:false,btnLabel:'装着'},
   ];
   if(nx){
    items.push({id:'shelter_upgrade',icon:'shelter',name:nx.name,badge:`Lv${nx.level}`,desc:nx.isBase&&!sd.isBase?'ここから正式拠点として防衛・増設が解放':'キャンプ／拠点の段階を上げる',cost:nx.cost,can:nearSh&&canUpgradeShelter(sh,s),eq:false,btnLabel:'建築'});
   }
   if(sh.level>0){
    items.push({id:'shelter_rest',icon:'rest',name:'休憩',badge:`+${sd.restHeal}`,desc:`${sd.name}の5m以内で体力＆感染回復`,cost:{},can:nearSh&&!(sh.restCd>0),eq:false,btnLabel:sh.restCd>0?`${Math.ceil(sh.restCd)}s`:'休む'});
   }
   if(isOfficialBase(sh)){
    items.push({id:'wall',icon:'wall',name:'拠点防壁',badge:`${b.wall}`,desc:'拠点の防衛耐久を強化',cost:cWall,can:can&&s.scrap>=cWall.scrap&&s.cloth>=cWall.cloth,eq:false,btnLabel:'増設'});
    items.push({id:'infirmary',icon:'infirmary',name:'拠点救護所',badge:`${b.infirmary}`,desc:'防衛成功時の回復量を増加',cost:cInf,can:can&&s.scrap>=cInf.scrap&&s.cloth>=cInf.cloth,eq:false,btnLabel:'増設'});
    items.push({id:'raid',icon:'raid',name:'救援信号',badge:`${f.held}`,desc:'襲撃イベントを開始',cost:{},can,eq:false,btnLabel:'開始'});
   }
   body=renderMc(items,`<span class="zr-inv-chip">${iconSvg('shelter',14)}Lv.${sh.level} ${sd.name}</span>`);
  }else if(tab==='traps'){
   const items=Object.values(TRAP_DEFS).map(t=>{
    const techOk=canCraftTrap(a,t.id), req=TRAP_TECH_REQ[t.id];
    const affordable=s.scrap>=t.cost.scrap&&s.cloth>=t.cost.cloth&&(s.parts||0)>=t.cost.parts&&f.traps.traps.length<12;
    return {id:`trap:${t.id}`,icon:t.id,name:t.name,badge:!techOk?'🔒':'',desc:techOk?`目の前に設置（${f.traps.traps.length}/12）`:`要:${TECH_RECIPES[req].name}`,cost:t.cost,can:techOk&&affordable,eq:false,btnLabel:'設置'};
   });
   body=renderMc(items);
  }else if(tab==='items'){
   const hp=Math.max(0,Math.round(this.game.hp||0)), mx=Math.round(this.game.maxHp||100);
   const inf=Math.round(Math.min(100,Math.max(0,s.infection||0)));
   const hun=Math.round(Math.min(100,Math.max(0,s.hunger??100)));
   const vit=(label,val,cls)=>`<div class="zr-vital ${cls}"><em>${label}</em><div class="zr-vital-bar"><i style="width:${Math.min(100,Math.max(0,val))}%"></i></div><b>${Math.round(val)}%</b></div>`;
   const vitals=`<div class="zr-vitals">${vit('HP',mx>0?hp/mx*100:0,'hp')}${vit('感染',inf,'inf')}${vit('満腹',hun,'hun')}</div>`;
   const quick=[
    {id:'use_meds',icon:'meds',name:'薬を飲む',badge:`${s.meds||0}`,desc:'薬×1 → 感染-40%・HP+10',cost:{meds:1},can:(s.meds||0)>=1&&((s.infection||0)>0||this.game.hp<this.game.maxHp),btnLabel:'飲む'},
    {id:'eat_food',icon:'food',name:'非常食を食べる',badge:`${s.food||0}`,desc:'食料×1 → 満腹+45%・HP+12',cost:{food:1},can:(s.food||0)>=1&&((s.hunger??100)<100||this.game.hp<this.game.maxHp),btnLabel:'食べる'},
    {id:'medkit',icon:'meds',name:'手当て',badge:'+35',desc:'布×1＋薬×1 → HP+35・感染-15%',cost:{cloth:1,meds:1},can:s.cloth>=1&&(s.meds||0)>=1&&(this.game.hp<this.game.maxHp||(s.infection||0)>0),btnLabel:'使用'},
    {id:'filter',icon:'filter',name:'ろ過器交換',badge:`${s.filters}`,desc:'鉄×1＋布×1 → 感染進行抑制＆浄化-25%',cost:{scrap:1,cloth:1},can:s.scrap>=1&&s.cloth>=1,btnLabel:'交換'},
   ];
   const matNames={scrap:'鉄くず',cloth:'布',meds:'薬',food:'食料',parts:'部品',fuel:'燃料',gunpowder:'火薬',steel:'鋼鉄',spring:'バネ',explosive:'爆薬'};
   const matRoles={
     scrap:'武器・建築・修理のコスト', cloth:'手当て・ろ過器・建築に使う', meds:'飲むと感染-40%・HP+10',
     food:'食べると満腹+45%・HP+12', parts:'銃器の修理・改造・消音器に使う', fuel:'乗り物の燃料',
     gunpowder:'弾薬と爆薬の原料', steel:'精製素材。高性能な武器・建築に', spring:'精製素材。銃の調整に', explosive:'爆薬・罠・精製に',
   };
   // カテゴリ別の行リスト（アイコン＋名前＋説明文）。素材と投げ道具はボタンなしで数だけ右に置く。
   const infoRow=(icon,name,desc,count)=>`<div class="zr-row-card ${(count||0)>0?'has':''}"><div class="zr-row-ico">${iconSvg(icon,32)}</div><div class="zr-row-body"><div class="zr-row-name">${name}</div><div class="zr-row-desc">${desc}</div></div><span class="zr-inv-chip">×${count||0}</span></div>`;
   const matRows=Object.entries(matNames).map(([k,label])=>infoRow(k,label,matRoles[k]||'',s[k]||0)).join('');
   const throwRows=THROWABLE_IDS.map((id)=>{const d=THROWABLE_DEFS[id];return infoRow(id,d.name,`${d.desc}（投げて使う）`,s[d.stockKey]||0);}).join('');
   // スクロールさせず一画面で見渡す: カテゴリ一覧 → タップで階層（中身）へ、戻るボタンで一覧へ。
   const cat=this.bagCat;
   const catCard=(id,icon,name,sub)=>`<button data-field="bagcat:${id}" class="zr-bag-cat">${iconSvg(icon,34)}<span class="zr-bag-cat-body"><b>${name}</b><small>${sub}</small></span><span class="zr-bag-cat-arrow">›</span></button>`;
   const backBtn=`<button data-field="bagcat:" class="zr-bag-back">‹ カテゴリ一覧へ戻る</button>`;
   if(cat==='heal'){
     body=`<div class="zr-bag-items">${backBtn}<h3 class="zr-sub-h">回復・状態</h3>${renderMc(quick)}</div>`;
   }else if(cat==='mats'){
     body=`<div class="zr-bag-items">${backBtn}<h3 class="zr-sub-h">素材</h3><div class="zr-mc-list">${matRows}</div></div>`;
   }else if(cat==='throw'){
     body=`<div class="zr-bag-items">${backBtn}<h3 class="zr-sub-h">投げ道具</h3><div class="zr-mc-list">${throwRows}</div></div>`;
   }else{
     const ownedMats=Object.keys(matNames).filter((k)=>(s[k]||0)>0).length;
     const throwTotal=THROWABLE_IDS.reduce((n,id)=>n+(s[THROWABLE_DEFS[id].stockKey]||0),0);
     body=`<div class="zr-bag-items">${vitals}<div class="zr-bag-cats">`
       +catCard('heal','meds','回復・状態',`薬・非常食など ${quick.length}種`)
       +catCard('mats','scrap','素材',`${ownedMats}/${Object.keys(matNames).length} 種を所持`)
       +catCard('throw','knife','投げ道具',`合計 ${throwTotal} 個`)
       +`</div></div>`;
   }
  }else if(tab==='equip'){
   const items=[];
   const activeThrow=activeThrowableId(f.knives,s);
   for(const id of THROWABLE_IDS){
    const d=THROWABLE_DEFS[id], count=s[d.stockKey], eq=id===activeThrow;
    if(count<1)continue;
    items.push({id:`throw_sel:${id}`,icon:id,name:d.name,badge:`${count}`,desc:d.desc,can:!eq,eq,btnLabel:eq?'装備中':'切替'});
   }
   for(const m of Object.values(MELEE_RECIPES)){
    if(!a.unlockedMelee.includes(m.id))continue;
    const eq=a.melee===m.id, lv=weaponLevel(a,m.id);
    items.push({id:`melee:${m.id}`,icon:m.id,name:lv>0?`${m.name} +${lv}`:m.name,badge:eq?'E':(lv>0?`+${lv}`:'✓'),desc:`近接・威力×${weaponUpgradeMul(a,m.id).toFixed(2)}`,cost:{},can:!eq,eq,btnLabel:eq?'E':'装備'});
   }
   for(const gn of Object.values(GUN_RECIPES)){
    if(!a.unlockedGuns.includes(gn.id))continue;
    const eq=a.equippedGun===gn.id, lv=weaponLevel(a,gn.id);
    items.push({id:`gun:${gn.id}`,icon:`gun:${gn.id}`,name:lv>0?`${gn.name} +${lv}`:gn.name,badge:eq?'E':(lv>0?`+${lv}`:'✓'),desc:`遠距離・威力×${weaponUpgradeMul(a,gn.id).toFixed(2)}`,cost:{},can:!eq,eq,btnLabel:eq?'E':'装備'});
   }
   const slotNames={head:'頭',body:'胴',cloak:'マント',legs:'脚'};
   for(const d of Object.values(ARMOR_DEFS)){
    if(!f.armor.unlocked.includes(d.id))continue;
    const wearing=f.armor.equipped[d.slot]===d.id;
    items.push({id:`armor:${d.id}`,icon:d.slot,name:d.name,badge:wearing?'E':'✓',desc:`${slotNames[d.slot]} ｜ 防+${d.defense}${d.hpBonus?` HP+${d.hpBonus}`:''} ${stealthTag(d.stealthMul)}`,cost:{},can:!wearing,eq:wearing,btnLabel:wearing?'E':'装備'});
   }
   if(!items.length){
    body=`<p class="zr-empty">まだ装備はありません。クラフトで武器・防具を作るとここに並びます。</p>`;
   }else{
    const at=armorTotals(f.armor);
    const chips=`<span class="zr-inv-chip">${iconSvg('body',14)}防+${at.defense}</span><span class="zr-inv-chip">${iconSvg('meds',14)}HP+${at.hpBonus}</span>${stealthChip(at)}`;
    body=renderMc(items,chips);
   }
  }else if(tab==='trade'){
   const matNames={scrap:'鉄くず',cloth:'布',meds:'薬',food:'食料',parts:'部品',fuel:'燃料',gunpowder:'火薬',steel:'鋼鉄',spring:'バネ',explosive:'爆薬'};
   const items=TRADE_OFFERS.map(o=>{
    const giveTxt=Object.entries(o.give).map(([k,v])=>`${matNames[k]||k}×${v}`).join(' + ');
    return {id:`trade:${o.id}`,icon:o.icon,name:o.name,badge:'',desc:`${giveTxt} と交換`,cost:o.give,can:canTrade(s,o.id),eq:false,btnLabel:'交換'};
   });
   body=renderMc(items,`<span class="zr-inv-chip">${iconSvg('shelter',14)}行商人の売店</span>`);
  }else if(tab==='vehicles'){
   const items=Object.values(VEHICLE_DEFS).map(v=>{
    const techOk=canCraftVehicle(a,v.id), req=VEHICLE_TECH_REQ[v.id];
    const affordable=s.scrap>=v.cost.scrap&&(s.parts||0)>=v.cost.parts&&(s.fuel||0)>=v.cost.fuel;
    return {id:`vehicle:${v.id}`,icon:v.id,name:v.name,badge:!techOk?'🔒':'',desc:techOk?'クラフト後、近づいて搭乗':`要:${TECH_RECIPES[req].name}`,cost:v.cost,can:techOk&&affordable,eq:false,btnLabel:'作成'};
   });
   body=renderMc(items);
  }else{
   const gr=f.growth, gb=growthBonuses(gr);
   const row=(name,node)=>`<p><b>${name}</b> Lv.${node.lv} (${rankOf(node.lv)}) ${Math.floor(levelProgress(node)*100)}%</p>`;
   const stHtml=Object.values(STAT_DEFS).map(d=>row(d.name,gr.stats[d.id])).join('');
   const maHtml=Object.values(MASTERY_DEFS).map(d=>row(d.name,gr.masteries[d.id])).join('');
   const at=armorTotals(f.armor);
   const visionMul=at.stealthMul*gb.stealthVisionMul;
   const visionTone=stealthTone(visionMul);
   body=`<div class="zr-book-cols"><div class="zr-col"><h3>HP ${100+gb.maxHpBonus} ／ ${Math.round(gb.defMul*100)}%</h3><h3>移動 ×${gb.moveSpeedMul.toFixed(2)} ／ 隠密速度 ×${gb.sneakSpeedMul.toFixed(2)}</h3><h3>視認 ×${visionMul.toFixed(2)} <span class="zr-st ${visionTone}">隠密 ${formatStealthRating(visionMul)}</span></h3><p>防具 隠密 ${formatStealthRating(at.stealthMul)} ／ 成長 視認 ×${gb.stealthVisionMul.toFixed(2)}</p>${stHtml}${btn('reset_growth','初期化')}</div><div class="zr-col"><h3>武器熟練</h3>${maHtml}</div></div>`;
   const compList=(this.game.zombies||[]).filter((z)=>z.companion&&z.alive!==false);
   const compSelZ=this.compSel?compList.find((z)=>String(z.id)===String(this.compSel)):null;
   if(compSelZ){
    const z=compSelZ, c=z.companion;
    const pct=(v,m)=>Math.max(0,Math.min(100,Math.round((v||0)/(m||1)*100)));
    const bar=(label,val,max)=>`<div class="zr-vital ${label==='感染'?'inf':'hp'}"><em>${label}</em><div class="zr-vital-bar"><i style="width:${pct(val,max)}%"></i></div><b>${Math.round(val||0)}/${max}</b></div>`;
    const armorRow=(slot,label)=>{
      const cur=c.equip.armor[slot];
      const nm=cur?(ARMOR_DEFS[cur]?.name||cur):'なし';
      return `<div class="zr-row-card"><div class="zr-row-body"><div class="zr-row-name">${label}</div><div class="zr-row-desc">${nm}</div></div><div class="zr-row-act">${btn(`comp:armor_next:${slot}`,'変更',false,'zr-craft-btn')}</div></div>`;
    };
    const bagRows=c.bag.map((wid)=>{
      const eq=c.equip.melee===wid;
      return `<div class="zr-row-card ${eq?'eq':''}"><div class="zr-row-ico">${iconSvg(wid,26)}</div><div class="zr-row-body"><div class="zr-row-name">${MELEE_RECIPES[wid]?.name||wid}</div><div class="zr-row-desc">${eq?'装備中':'武器袋'}</div></div><div class="zr-row-act">${eq?'':btn(`comp:bag_equip:${wid}`,'装備',false,'zr-craft-btn')}</div></div>`;
    }).join('');
    const gunName=c.equip.gun?(GUN_RECIPES[c.equip.gun]?.name||c.equip.gun):'なし（近接のみ）';
    const transferKey=(key,label)=>`<div class="zr-row-card"><div class="zr-row-ico">${iconSvg(key,26)}</div><div class="zr-row-body"><div class="zr-row-name">${label}</div><div class="zr-row-desc">自分 ×${s[key]||0} ／ 仲間 ×${c.inv[key]||0}</div></div><div class="zr-row-act">${btn(`comp:give:${key}`,'渡す',(s[key]||0)<1,'zr-craft-btn')}${btn(`comp:take:${key}`,'受け取る',(c.inv[key]||0)<1,'zr-craft-btn')}</div></div>`;
    body=`<button data-field="comp:back" class="zr-bag-back">‹ 仲間一覧へ戻る</button>`
      +`<h3 class="zr-sub-h">仲間：${z.displayName||'仲間'} <span class="zr-inv-chip">Lv.${c.level}</span></h3>`
      +`<div class="zr-vitals">${bar('HP',z.hp,z.maxHp)}${bar('感染',c.infection||0,100)}</div>`
      +`<h3 class="zr-sub-h">装備</h3><div class="zr-mc-list">`
      +`<div class="zr-row-card"><div class="zr-row-ico">${iconSvg(c.equip.melee,26)}</div><div class="zr-row-body"><div class="zr-row-name">近接武器</div><div class="zr-row-desc">${MELEE_RECIPES[c.equip.melee]?.name||c.equip.melee}</div></div><div class="zr-row-act">${btn('comp:melee_next','変更',c.bag.length<2,'zr-craft-btn')}</div></div>`
      +`<div class="zr-row-card"><div class="zr-row-body"><div class="zr-row-name">銃</div><div class="zr-row-desc">${gunName}</div></div><div class="zr-row-act">${btn('comp:gun_next','変更',false,'zr-craft-btn')}</div></div>`
      +ARMOR_SLOTS.map((slot)=>armorRow(slot,{head:'頭',body:'体',cloak:'背',legs:'脚'}[slot])).join('')
      +`</div>`
      +`<h3 class="zr-sub-h">武器袋</h3><div class="zr-mc-list">${bagRows||'<p class="zr-empty">武器なし</p>'}</div>`
      +`<h3 class="zr-sub-h">所持品のやり取り</h3><div class="zr-mc-list">${['meds','food','scrap','cloth','parts','fuel'].map((k)=>transferKey(k,{meds:'薬',food:'食料',scrap:'鉄くず',cloth:'布',parts:'部品',fuel:'燃料'}[k])).join('')}</div>`;
   }else{
    const compHtml=compList.length?compList.map((z)=>{
     const c=z.companion, pct=Math.max(0,Math.min(100,Math.round((z.hp||0)/(z.maxHp||1)*100)));
     const stateTxt=(z.ko||0)>0?'倒れている':(c.infection||0)>=50?'感染が進んでいる':'同行中';
     return `<div class="zr-row-card ${pct>0?'has':''}"><div class="zr-row-ico">${iconSvg(z.variant||'bandit',26)}</div><div class="zr-row-body"><div class="zr-row-name">${z.displayName||'仲間'} <span class="zr-inv-chip">Lv.${c.level}</span></div><div class="zr-vital hp"><em>HP</em><div class="zr-vital-bar"><i style="width:${pct}%"></i></div><b>${Math.round(z.hp||0)}/${z.maxHp}</b></div><div class="zr-row-desc">感染 ${Math.round(c.infection||0)}% ／ ${stateTxt} ／ 近接 ${MELEE_RECIPES[c.equip.melee]?.name||c.equip.melee}</div></div><div class="zr-row-act">${btn(`comp:open:${z.id}`,'詳細',false,'zr-craft-btn')}</div></div>`;
    }).join(''):'<p class="zr-empty">仲間はいない。倒れた人を治療すると、ごくまれに仲間になる。</p>';
    const favorHtml=`<h3 class="zr-sub-h">クラン友好度</h3><div class="zr-inv">${CLAN_IDS.map((id)=>`<span class="zr-inv-chip">${CLAN_DEFS[id].name} ${f.clanFavor?.[id]||0}</span>`).join('')}</div>`;
    body+=`<h3 class="zr-sub-h">仲間</h3><div class="zr-mc-list">${compHtml}</div>${favorHtml}`;
   }
  }
  this.el('.zr-book').innerHTML=`${head}<div class="zr-book-head">${tabs}</div>${inv}${body}<div class="zr-book-foot"><div class="zr-actions">${btn('resume','戻る')}${btn('hub',this.hubConfirm?'⚠ 本当に工房へ戻る？ もう一度タップ':'工房',false,this.hubConfirm?'zr-hub-btn armed':'zr-hub-btn')}</div></div>`;
 },
 end(){
  this.saveGrowth();
  this.game.state='over';this.input.reset();if(document.pointerLockElement===this.canvas)document.exitPointerLock();
  this.bgm.stop(false);this.show('over');
  this.el('.zt-over h2').textContent=this.field.reason||'力尽きた';
  this.el('.zt-res').textContent=`生存 ${fmtTime(this.field.time)} ／ 撃破 ${this.game.kills}（ステルス ${this.field.stealthKills}） ／ 制圧 ${this.field.encounters.completed}`;
 },
 refresh(dn=evaluateDayNight(this.field.time)){
  const f=this.field,g=this.game,s=f.stock;
  const activeEnc=f.encounters.active.find(e=>!e.done);
  const mounted=f.vehicles.vehicles.find(v=>v.id===f.vehicles.mountedId);
  const vTag=mounted?`[${VEHICLE_DEFS[mounted.vehicleId].name} ${Math.ceil(mounted.hp)}] `:f.inSmoke?'[煙] ':f.nearWarmth?'[暖] ':f.stance==='prone'?'[伏] ':f.stance==='crouch'?'[屈] ':'';
  const alertTag=f.alertedCount?`!${f.alertedCount}`:'';
  this.strip.children[0].innerHTML=`${dn.icon} ${dn.clockText} ${vTag}T${currentTier(f.arsenal)} ${alertTag} ${iconSvg('scrap',12)}${s.scrap} ${iconSvg('cloth',12)}${s.cloth} ${iconSvg('meds',12)}${s.meds||0} ${iconSvg('food',12)}${s.food||0} ${iconSvg('parts',12)}${s.parts||0}`;
  this.strip.children[1].textContent=f.defending?`防衛 ${Math.ceil(f.base.remaining)}s`:activeEnc?`${activeEnc.name} ${Math.round(distance(g.pos,activeEnc))}m`:'';
  const inf=Math.round(Math.min(100,Math.max(0,s.infection||0)));
  if(this.infectRow){
   this.infectRow.classList.toggle('warn',inf>=50&&inf<75);
   this.infectRow.classList.toggle('danger',inf>=75);
   this.infectTxt.textContent=inf>=75?`感染 危険 ${inf}%`:`感染 ${inf}%`;
   this.infectFill.style.width=`${inf}%`;
  }
  const hun=Math.round(Math.min(100,Math.max(0,s.hunger??100)));
  if(this.hungerRow){
   this.hungerRow.classList.toggle('warn',hun<=25&&hun>10);
   this.hungerRow.classList.toggle('danger',hun<=10);
   this.hungerTxt.textContent=hun<=10?`満腹 空腹 ${hun}%`:`満腹 ${hun}%`;
   this.hungerFill.style.width=`${hun}%`;
  }
  if(this.infectVig){
   const vigOp=inf<55?0:Math.min(0.95,(inf-55)/45);
   this.infectVig.style.opacity=vigOp.toFixed(2);
   this.infectVig.classList.toggle('danger',inf>=75);
  }
  const tier=inf>=90?3:inf>=75?2:inf>=50?1:0;
  if(tier>this.infectWarnTier&&g.state==='play'){
   const msg=tier===3?'感染 90%！限界目前！ろ過器・暖炉・水で今すぐ浄化！':tier===2?'感染 75%！危険！ろ過器や暖炉で浄化しよう':'感染 50%：手帳の「ろ過器」や暖炉で浄化できます';
   g.hud?.kill?.(msg,tier>=2,{zr:true});
  }
  this.infectWarnTier=tier;
  const lightBtn=this.dock.querySelector('[data-field="light"]');
  lightBtn.classList.toggle('on',this.lightOn);
  lightBtn.setAttribute('aria-pressed',String(this.lightOn));
  lightBtn.textContent=this.lightOn?'ライト:ON':dn.phase==='day'?'ライト':'ライト:OFF';
  const sneakBtn=this.dock.querySelector('[data-field="sneak"]');
  sneakBtn.classList.toggle('on',f.sneaking);
  const inGrassHidden=isConcealedInTallGrass({inTallGrass:Boolean(f.inTallGrass),sneaking:f.sneaking&&!mounted,prone:f.stance==='prone'&&!mounted,lightOn:this.lightOn});
  sneakBtn.textContent=inGrassHidden?'草隠れ':f.stance==='prone'?'伏せ中':f.stance==='crouch'?'しゃがみ':'姿勢:立';
  sneakBtn.hidden=Boolean(mounted);
  const parryBtn=this.dock.querySelector('[data-field="parry"]');
  parryBtn.hidden=Boolean(mounted);
  parryBtn.classList.toggle('on',(f.meleeArts.guardT||0)>0);
  const pebBtn=this.dock.querySelector('[data-field="pebble"]');
  pebBtn.hidden=Boolean(mounted);
  pebBtn.disabled=(f.gadgets.pebbleCd||0)>0;
  const knifeBtn=this.dock.querySelector('[data-field="knife"]');
  const throwable=THROWABLE_DEFS[activeThrowableId(f.knives,s)], count=s[throwable.stockKey];
  knifeBtn.hidden=Boolean(mounted);
  knifeBtn.disabled=count<1||f.knives.cd>0;
  knifeBtn.textContent=count>0?`${throwable.dockLabel}(${count})`:'投擲(0)';
  const smkBtn=this.dock.querySelector('[data-field="smoke"]');
  smkBtn.hidden=Boolean(mounted);
  smkBtn.textContent=(s.smokes||0)>0?`煙幕(${s.smokes})`:'煙幕';
  const killBtn=this.dock.querySelector('[data-field="stealthkill"]');
  killBtn.hidden=!f.stealthTarget||Boolean(mounted);
  const treatBtn=this.dock.querySelector('[data-field="treat"]');
  if(treatBtn){
   const kt=f.koTarget;
   treatBtn.hidden=!kt||Boolean(mounted);
   if(kt){
    treatBtn.textContent=kt.companion?'治療（仲間）':`治療（薬${f.stock.meds||0}）`;
    treatBtn.disabled=!kt.companion&&(f.stock.meds||0)<1;
   }
  }
  const houseBtn=this.dock.querySelector('[data-field="house_act"]');
  if(houseBtn){
   const nh=f.nearbyHouse;
   houseBtn.hidden=!nh||Boolean(mounted);
   if(nh)houseBtn.textContent=nh.kind==='trader'?'取引':nh.kind==='bandit'?'漁る':'話す';
  }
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
  if(g.state==='pause'){
   if(this.forge){
    if(!this.forge.done){
     stepForgeSession(this.forge,dt);
     const cur=this.el('.zr-forge-cur');
     if(cur)cur.style.left=`${(this.forge.pos*100).toFixed(1)}%`;
    }else{
     this.forge.finishWait-=dt;
     if(this.forge.finishWait<=0){this.forge=null;this.book();}
    }
   }
   return;
  }
  if(g.state==='over')return;
  this.meanFrame+=(Math.min(120,elapsed)-this.meanFrame)*.035;

  const f=this.field;
  const dn=evaluateDayNight(f.time);
  if(g.todP?.night!==dn.night||g.todP?.sunset!==dn.sunset)g.applyTod(dn.todPeriod);
  if(g.state==='play'&&dn.phase!==this._lastDayPhase){
   this._lastDayPhase=dn.phase;
   if(dn.phase==='sunset')g.hud?.kill?.('日が沈みます… 明かりや拠点の準備を',false,{zr:true});
   if(dn.phase==='night')g.hud?.kill?.('夜になりました。ライト(L)や暖炉の明かりが頼りです',true,{zr:true});
  }
  const mounted=f.vehicles.vehicles.find(v=>v.id===f.vehicles.mountedId);
  const rawInp=this.input.read();
  const inp={...rawInp};
  const aTot=armorTotals(f.armor);

  // ── 暗殺モーション（ステルスフィニッシュ）の進行 ────────────
  // 発動から hitAt までは敵を生かしたまま専用クリップを演じ、ヒット瞬間にだけ致命ダメージを確定させる。
  const fin=stepStealthFinish(this.stealthFinish,dt);
  if(fin.cueNow&&fin.target?.alive){
   this.sfx.thud?.();
   g.shake=Math.max(g.shake||0,0.08);
  }
  if(fin.strikeNow&&fin.target?.alive){
   const tgt=fin.target;
   const isPaired=Boolean(fin.pairedPose);
   const isGerman=fin.id==='german'||fin.id==='german_hold'||fin.id==='chokeslam'||String(fin.id).startsWith('powerbomb_')||String(fin.id).startsWith('piledriver_');
   const isChoke=fin.id==='choke';
   const isSkull=fin.id==='skull';
   const isThroat=fin.id==='throat';
   const dir={x:tgt.x-g.pos.x,y:0,z:tgt.z-g.pos.z};
   const activeDur=this.stealthFinish.active?.duration||0;
   g.hitZombie(tgt,999,true,dir,{x:tgt.x,y:1.2,z:tgt.z},{cause:'stealth',knock:isPaired?0:0.4,quiet:true,
    pairedFinish:isPaired?activeDur*(1-fin.progress):0});
   const fxFwd=new THREE.Vector3(-Math.sin(g.yaw),0,-Math.cos(g.yaw));
   const fxRight=new THREE.Vector3(Math.cos(g.yaw),0,-Math.sin(g.yaw));
   const fxPos=new THREE.Vector3(g.pos.x+fxFwd.x*0.64,(g.pos.y||0)+(isSkull?0.96:1.38),g.pos.z+fxFwd.z*0.64);
   if(isChoke){
    g.hitstop=Math.max(g.hitstop||0,0.04);
    g.shake=Math.max(g.shake||0,0.08);
    this.sfx.thud?.();
    const ctx=this.sfx.ctx;
    if(ctx&&!this.sfx.muted)this.sfx._tone?.(ctx.currentTime,.14,{f0:68,f1:36,gain:.22});
   }else if(isSkull){
    g.hitstop=Math.max(g.hitstop||0,0.09);
    g.shake=Math.max(g.shake||0,0.22);
    g.fx?.meleeHitFx?.(fxPos,fxFwd,'v',f.arsenal.melee||'bat',fxRight);
    this.sfx.smack?.(f.arsenal.melee||'bat',1.0);
    const ctx=this.sfx.ctx;
    if(ctx&&!this.sfx.muted)this.sfx._tone?.(ctx.currentTime,.14,{f0:74,f1:40,gain:.28});
   }else if(isThroat){
    g.hitstop=Math.max(g.hitstop||0,0.07);
    g.shake=Math.max(g.shake||0,0.14);
    g.fx?.meleeHitFx?.(fxPos,fxFwd,'h','katana',fxRight);
    this.sfx.swish?.('katana');
    this.sfx.smack?.('katana',0.95);
   }else{
    g.hitstop=Math.max(g.hitstop||0,isGerman?0.09:0.06);
    g.shake=Math.max(g.shake||0,isGerman?0.24:0.14);
    this.sfx.smack?.(isGerman?'hammer':(f.arsenal.melee||'bat'),isGerman?1.0:0.9);
   }
   f.stealthKills++;
   // 従来のステルスキル報酬（鉄+2 部品+1）はヒット確定時にまとめて得る
   f.stock.scrap=(f.stock.scrap||0)+2;
   f.stock.parts=(f.stock.parts||0)+1;
  }
  // ペア技は着地点まで受け手クリップに任せ、死体を汎用の倒れモーションに戻さない。
  // 着弾後は約18秒間そのまま最終姿勢（ジャーマンくの字・パイルドライバー悶絶・大の字等）で残す。
  if(fin.done&&fin.pairedPose&&fin.target&&!fin.target.alive){
   const orig=this._finishOrigin||{x:g.pos.x,y:g.pos.y||0,z:g.pos.z,yaw:g.yaw};
   const tgt=fin.target,{x,z}=fin.pairedPose,s=Math.sin(orig.yaw),c=Math.cos(orig.yaw);
   tgt.x=orig.x+x*c+z*s;tgt.z=orig.z-x*s+z*c;tgt.y=orig.y;tgt.yaw=orig.yaw;
   tgt.vx=tgt.vz=tgt.vy=tgt.kvx=tgt.kvz=0;tgt.deadT=-12;
   this._finishOrigin=null;
  }else if(fin.done&&fin.target&&fin.backOffset>0){
   const tgt=fin.target;
   tgt.x=g.pos.x+Math.sin(g.yaw)*fin.backOffset;
   tgt.z=g.pos.z+Math.cos(g.yaw)*fin.backOffset;
   tgt.vx=0;tgt.vz=0;tgt.vy=0;tgt.kvx=0;tgt.kvz=0;
   if(tgt.model?.root){
    tgt.model.root.position.set(tgt.x,tgt.y||0,tgt.z);
    tgt.model.root.rotation.y=g.yaw;
   }
   // 死亡ラグドール（zrRagdoll）は毎フレーム deathAnim.pos から座標を書き戻すため、
   // そのままだと着地点が投げの勢いに流される。ラグドール側の位置・速度も着地点へ固定する。
   const da=tgt.deathAnim;
   if(da){
    da.pos.x=tgt.x;da.pos.z=tgt.z;da.pos.y=0;
    da.vel.x=0;da.vel.y=0;da.vel.z=0;
    da.yaw=g.yaw;da.spinY=0;da.tiltVel.x=0;da.tiltVel.z=0;
   }
  }

  if(g.state==='play'){
   if(mounted){
    inp.mx=0;inp.my=0;inp.fire=false;inp.melee=false;
   }else{
    if(!hasGun(f.arsenal)){
     if(rawInp.fire)inp.melee=true;
     inp.fire=false;
     inp.aim=false;
    }
    const gb=growthBonuses(f.growth);
    const baseMul=f.sneaking?(f.stance==='prone'?STEALTH_CFG.proneSpeedMul:STEALTH_CFG.sneakSpeedMul):1;
    const speedGrowthMul=f.sneaking?gb.sneakSpeedMul:gb.moveSpeedMul;
    // 料理・防具・成長をすべて掛けた最終値にも安全上限（当たり判定・物理の破綻防止）
    const moveMul=Math.min(1.85,aTot.speedMul*(f.mealSpeedMul||1)*(f.hungerSpeedMul||1)*baseMul*speedGrowthMul);
    inp.mx*=moveMul;inp.my*=moveMul;
    if(!fin.done&&f.sneaking&&(rawInp.melee||(!hasGun(f.arsenal)&&rawInp.fire))&&f.stealthTarget){inp.melee=false;this.doStealthKill();}
    this._prevMeleeN=g.mN||0;
   }
  }

  const runningFinish=this.stealthFinish.active;
  const playerLocked=(runningFinish&&!fin.playerFree)||(fin.done&&fin.pairedPose&&!fin.playerFree);
  if(playerLocked){
   inp.mx=0;inp.my=0;inp.fire=false;inp.melee=false;
   if(runningFinish?.pairedPose||fin.pairedPose){
    inp.lx=0;inp.ly=0;inp.aim=false;
    inp.events=inp.events.filter(ev=>ev!=='jump');
   }
  }
  const rangedId=g.state==='play'&&!mounted?activeRangedDef(f.arsenal)?.id:null;
  // Position the stock FX anchor before Game.update can emit a flash or tracer.
  this.actors.setPlayerRanged((fin.active&&!fin.playerFree)||g.mSt?.active?null:rangedId);
  g.update(dt,inp);
  if(g.state==='play'&&!mounted&&(g.mN||0)!==this._prevMeleeN){
   const sw=triggerMeleeSwing(f.meleeCombo,f.arsenal.melee||'stick');
   if(sw?.move)f.message=`${sw.move.name}${sw.isFinisher?' ★':''}`;
  }
  if(g.state==='play'&&!mounted&&!hasGun(f.arsenal)&&g.p?.holder)g.p.holder.visible=false;

  if(g.state==='play'){
   stepMeleeArts(f.meleeArts,dt);
   stepKnives(f.knives,dt);
   this.syncKnifeFlight();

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
    this.actors.updatePlayer(dt,{armed:true});
    const keys=this.input.keys;
    const ascend=this.holdAlt.ascend||keys?.has('Space');
    const descend=this.holdAlt.descend||keys?.has('ShiftLeft')||keys?.has('KeyC');
    const vRes=stepVehicle(f.vehicles,{
     mx:rawInp.mx,my:rawInp.my,yaw:g.yaw+Math.PI,fire:rawInp.fire,ascend,descend
    },dt,g.zombies,g.map.half-2);
    if(vRes.active){
     const vgY=g.map?.terrain?g.map.terrain.heightAt(vRes.pos.x,vRes.pos.z):0;
     const vY=mounted.vehicleId==='heli'?Math.max(vgY,vRes.pos.y):vgY;
     g.pos.set(vRes.pos.x,vY,vRes.pos.z);
     vRes.pos.y=vY;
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
    const P=g.p, st=f.stance||'stand', armed=hasGun(f.arsenal);
    P.root.scale.set(1,1,1);
    const mc=stepMeleeCombo(f.meleeCombo,dt);
    if(this.actors.player){
     const combo=g.mSt.active?{
      swinging:true,weaponId:g.mW.precision?f.arsenal.melee:f.meleeCombo.weaponId,step:g.mW.precision?g.mSt.step:f.meleeCombo.step,
      progress:g.mW.precision?g.mSt.t/meleeDur(g.mW,g.mSt.step):meleeVisualProgress(g.mSt.t/meleeDur(g.mW,g.mSt.step),g.mW.hitAt),
     }:null;
     const stealthLv=f.growth?.stats?.stealth?.lv??1;
     this.actors.updatePlayer(dt,{stance:st,armed,rangedId,meleeId:f.arsenal.melee,combo,finish:fin.playerFree?null:fin,stealthLv});
     if(st==='prone'&&g.camera.position.y>0.45)g.camera.position.y=Math.max(0.42,g.camera.position.y-1.05);
     if(st==='crouch'&&g.camera.position.y>0.6)g.camera.position.y-=(0.42+sneakTier(stealthLv)*0.06);
    }else{
    const swinging=Boolean(mc.swinging||g.mSt?.active);
    P.armR.rotation.order='YXZ';P.armL.rotation.order='YXZ';
    if(st==='prone'){
     const crawl=Math.sin(g.walkPhase*1.3)*g.moveAmt;
     P.root.position.y=g.pos.y+0.22;
     P.torso.position.y=0.06;
     P.torso.rotation.set(-Math.PI/2+0.10,0,0);
     P.headPivot.rotation.x=Math.PI/2-0.24;
     P.aim.rotation.set(0,0,0);
     P.legs[0].position.y=0.06;P.legs[1].position.y=0.06;
     P.legs[0].rotation.x=Math.PI/2-0.12+crawl*0.28;
     P.legs[1].rotation.x=Math.PI/2-0.12-crawl*0.28;
     P.armL.position.set(-0.33,0,0);P.armR.position.set(0.33,0,0);
     P.armL.rotation.set(2.4+crawl*0.4,0,0.1);
     P.armR.rotation.set(2.4-crawl*0.4,0,-0.1);
     if(g.mHold)g.mHold.visible=!armed;
     if(g.camera.position.y>0.45)g.camera.position.y=Math.max(0.42,g.camera.position.y-1.05);
    }else{
     if(st==='crouch'){
      const sw=Math.sin(g.walkPhase)*g.moveAmt;
      P.torso.position.y=0.50+Math.abs(sw)*0.03;
      P.torso.rotation.x=-0.34;
      P.headPivot.rotation.x+=0.30;
      P.legs[0].position.y=0.50;P.legs[1].position.y=0.50;
      P.legs[0].rotation.x=0.58+sw*0.45;P.legs[1].rotation.x=-0.42-sw*0.45;
      if(g.camera.position.y>0.7)g.camera.position.y-=0.42;
     }else{
      P.torso.rotation.x=0;
      P.legs[0].position.y=0.74;P.legs[1].position.y=0.74;
     }
     if(swinging&&mc.pose){
      // 原作meleeAnimの二重回転を解除し、右手に握った武器ごと13段コンボ軌道で振る
      P.aim.rotation.set(g.pitch*0.2,0,0);
      P.holder.visible=false;
      if(g.mHold){
       g.mHold.visible=true;
       g.mHold.rotation.set(0.15+mc.pose.weapon.rx*0.4,mc.pose.weapon.ry*0.4,mc.pose.weapon.rz*0.5);
      }
      P.torso.rotation.y=mc.pose.torso.ry;
      P.torso.rotation.x+=mc.pose.torso.rx*0.45;
      P.armR.position.set(0.33,0,0);P.armL.position.set(-0.33,0,0);
      P.armR.rotation.set(1.35-mc.pose.armR.rx*0.75,mc.pose.armR.ry,mc.pose.armR.rz);
      P.armL.rotation.set(0.75-mc.pose.armL.rx*0.65,mc.pose.armL.ry*0.75,mc.pose.armL.rz*0.6);
     }else if(!armed){
      // 近接メイン時：右手に常に武器を握って構え、左手は歩行に合わせて自然に振る
      const walkSw=Math.sin(g.walkPhase||0)*(g.moveAmt||0);
      P.aim.rotation.set(0,0,0);
      P.holder.visible=false;
      if(g.mHold){g.mHold.visible=true;g.mHold.rotation.set(0.2,0,0);}
      P.torso.rotation.y=0;
      P.armR.position.set(0.33,0,0);P.armL.position.set(-0.33,0,0);
      P.armR.rotation.set(0.78+walkSw*0.22,0.14,-0.06);
      P.armL.rotation.set(-walkSw*0.55,0,0.06);
     }else{
      // 銃装備時：下向き素体の両腕を前(+1.42rad)へ上げ、銃のグリップ＆ハンドガードに合わせる
      const origArmLX=P.armL.rotation.x||0, origArmLY=P.armL.rotation.y||-0.72;
      if(g.mHold)g.mHold.visible=false;
      P.torso.rotation.y=0;
      P.armR.position.set(0.33,0,0.24);
      P.armR.rotation.set(1.42,0.06,0);
      P.armL.position.set(-0.33,0,0.16);
      P.armL.rotation.set(1.42+origArmLX,origArmLY*0.8,0);
     }
    }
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

   // クラン派閥＆人間vsゾンビの鉢合わせ喧嘩（間合い取り・回り込み・武器振り・ヒット演出付き）
   for(const z of g.zombies)if(z.inSkirmish)z.inSkirmish=false;
   const fightRes=stepFactionFights(g.zombies,dt);
   f.skirmishCount=fightRes.skirmishCount;
   for(const eng of fightRes.engagements){
    const a=eng.attacker;
    a.inSkirmish=true;
    a.yaw=Math.atan2(-eng.dx,-eng.dz);
    const invD=eng.dist>1e-4?1/eng.dist:0;
    const ux=eng.dx*invD, uz=eng.dz*invD;
    const sp=(a.speed||2.2)*dt;
    if(eng.dist>2.1){
     // 間合いまで踏み込む
     a.x+=ux*sp*0.65;
     a.z+=uz*sp*0.65;
    }else if(eng.dist<1.25){
     // 密着しすぎを防ぐ小さな後退
     a.x-=ux*sp*0.55;
     a.z-=uz*sp*0.55;
    }else if(!(a.skirmishSwingT>0)){
     // 攻撃待機中は横へ小さく回り込んで「睨み合い＋間合い取り」の動きを出す
     const strafeSign=((String(a.id||'').charCodeAt(0)||1)%2===0?1:-1);
     a.x+=-uz*strafeSign*sp*0.38;
     a.z+=ux*strafeSign*sp*0.38;
    }
   }
   for(const atk of fightRes.attacks){
    if(!atk.target.alive)continue;
    const a=atk.attacker, t=atk.target;
    const dx=t.x-a.x, dz=t.z-a.z, d=Math.hypot(dx,dz)||1;
    const ux=dx/d, uz=dz/d;
    // 攻撃モーション起動＋小さな踏み込み＆受け手ノックバック
    a.skirmishSwingDur=a.faction==='human'?0.62:0.78;
    a.skirmishSwingT=a.skirmishSwingDur;
    a.x+=ux*0.18; a.z+=uz*0.18;
    t.x+=ux*0.32; t.z+=uz*0.32;
    g.hitZombie(t,atk.damage,false,{x:dx,y:0.2,z:dz},{x:t.x,y:1.0,z:t.z},{quiet:true,factionFight:true,knock:0.9});
    // プレイヤーから視認距離内ならヒット火花＆控えめな打撃音を鳴らす
    const pDist=Math.hypot(t.x-g.pos.x,t.z-g.pos.z);
    if(pDist<38){
     g.fx?.meleeHitFx?.(new THREE.Vector3(t.x,(t.y||0)+1.15,t.z),new THREE.Vector3(ux,0,uz),'h','bat',new THREE.Vector3(-uz,0,ux));
     if(pDist<22)this.sfx.smack?.('stick',0.35*(1-pDist/22));
    }
   }

   // エンカウンターステップ（山賊キャンプ／投下物資／三つ巴）
   const encRes=stepEncounters(f.encounters,{x:g.pos.x,z:g.pos.z,sneaking:f.sneaking},g.zombies,dt);
   for(const cl of encRes.claimed){
    applyLootToStock(f.stock,cl.loot);
    const bp=rollBlueprintDrop(f.blueprints,'camp');
    if(bp.duplicate){f.stock.parts=(f.stock.parts||0)+bp.bonusParts;f.stock.scrap+=bp.bonusScrap;}
    const bpTxt=bp.blueprint?` ＋ ${bp.blueprint.name}`:'';
    f.message=`${cl.name}制圧！ ${cl.loot.label}${bpTxt}`;
    g.hud?.banner?.(`${cl.name} 制圧！`,cl.loot.label+bpTxt,{zr:true});
    this.sfx.pickup?.();
    if(cl.noiseRadius>0)alertNoise(g.zombies,g.pos,cl.noiseRadius);
   }
   if(f.encounters.active.length===0&&f.encounters.cooldown<=0){
    this.spawnNextEncounter();
   }

   // ステルスステップ（煙幕内は視線完全遮断、地形の側溝・丘・クレーターによる3D視線遮蔽）
   const pEyeH=f.stance==='prone'?0.35:f.stance==='crouch'?0.92:1.48;
   const baseLineClear=g.nav?.lineClear?(ax,az,bx,bz)=>{
    const t=g.map?.terrain;
    return g.nav.lineClear(ax,(t?t.heightAt(ax,az):0)+1.45,az,bx,(t?t.heightAt(bx,bz):0)+pEyeH,bz);
   }:()=>true;
   const lineClear=f.inSmoke?()=>false:baseLineClear;
   const attractTarget=trapRes.attractTarget||gadRes.activeLure;
   const stealthMul=aTot.stealthMul*growthBonuses(f.growth).stealthVisionMul*nightStealthMul(dn.night,this.lightOn);
   const grassHit=g.map?.stealthGrassIndex?.query(g.pos.x,g.pos.z);
   const inTallGrass=Boolean(grassHit?.inGrass);
   f.inTallGrass=inTallGrass;
   const st=stepStealth(g.zombies.filter((z)=>!z.companion&&!(z.ko>0)),{x:g.pos.x,z:g.pos.z,y:g.pos.y,sneaking:f.sneaking&&!mounted,prone:f.stance==='prone'&&!mounted,stealthMul,night:dn.night,lightOn:this.lightOn,inTallGrass},dt,{
    forceAlert:f.defending,attractTarget,lineClear
   });
   f.alertedCount=st.alerted;
   // 友好度が上がったクランの人間はプレイヤーを追わない
   for(const z of g.zombies){
    if(z.faction==='human'&&z.clan&&!z.companion&&!(z.ko>0)&&(f.clanFavor?.[z.clan]||0)>=CLAN_FRIENDLY_AT){
     z.alerted=false;z.aware=0;z.smokeT=Math.max(z.smokeT||0,0.25);
    }
   }
   stepCompanions(f,g,dt);
   // 落ちている武器: 未所持なら解放し、所持済みなら鉄くず1に分解する
   for(let i=(f.weaponDrops||[]).length-1;i>=0;i--){
    const d=f.weaponDrops[i];
    if(Math.hypot(d.x-g.pos.x,d.z-g.pos.z)<1.1){
     f.weaponDrops.splice(i,1);
     if(!f.arsenal.unlockedMelee.includes(d.weapon)){
      f.arsenal.unlockedMelee.push(d.weapon);
      f.message=`${MELEE_RECIPES[d.weapon]?.name||d.weapon}を手に入れた！`;
     }else{
      f.stock.scrap=(f.stock.scrap||0)+1;
      f.message='武器を分解して鉄くず+1';
     }
     this.sfx.pickup?.();
    }
   }
   // 治療できる倒れた人間（15秒以内）を探す
   f.koTarget=null;
   {let kd=2.2;
    for(const z of g.zombies){if(z.alive!==false&&(z.ko||0)>0){const d=Math.hypot(z.x-g.pos.x,z.z-g.pos.z);if(d<=kd){kd=d;f.koTarget=z;}}}}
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

   // 誰かの家（ダイイングライト風セーフゾーン押し戻し・住人の呼びかけ・山賊アジトの待ち伏せ）
   const hRes=stepHouses(f.houses,g.pos,dt,Math.random,g.zombies);
   f.nearbyHouse=findNearbyHouse(f.houses,g.pos,5.4);
   for(const amb of hRes.ambushes){
    for(const gd of amb.guards){
     this.restore?.spawnCustom?.(gd.kind,'human',null,gd.x,gd.z,gd.yaw,true);
    }
   }

   // 廃墟ビル：入口に近づくと山賊が待ち伏せている（1棟につき1回）
   for(const ruin of f.ruins||[]){
    if(!ruin.ambush?.length||this.ruinAmbush.has(ruin.id))continue;
    const dx=ruin.entrance.x-g.pos.x, dz=ruin.entrance.z-g.pos.z;
    if(dx*dx+dz*dz>18*18)continue;
    this.ruinAmbush.add(ruin.id);
    for(const a of ruin.ambush){
     const yaw=Math.atan2(ruin.entrance.x-a.x,ruin.entrance.z-a.z);
     this.restore?.spawnCustom?.('bandit','human',null,a.x,a.z,yaw,true);
    }
    g.hud?.banner?.('廃墟を見つけた',`${ruin.name} — 中を漁れ`,{zr:true});
   }

   // 人間敵＆家の住人の吹き出し更新＆頭上投影
   const chatterBubbles=stepChatter(f.chatter,g.zombies,g.pos,dt).map(b=>({x:b.zombie.x,y:(b.zombie.y||0)+2.35,z:b.zombie.z,text:b.text,ttl:b.ttl}));
   const bubbles=[...hRes.bubbles,...chatterBubbles];
   if(this.bubbleEls&&g.camera){
    const w=this.root.clientWidth||window.innerWidth, h=this.root.clientHeight||window.innerHeight;
    for(let i=0;i<this.bubbleEls.length;i++){
     const el=this.bubbleEls[i], b=bubbles[i];
     if(!b){el.hidden=true;continue;}
     this.bubbleVec.set(b.x,b.y,b.z).project(g.camera);
     if(this.bubbleVec.z<-1||this.bubbleVec.z>1||Math.abs(this.bubbleVec.x)>1.05||Math.abs(this.bubbleVec.y)>1.05){
      el.hidden=true;continue;
     }
     const sx=(this.bubbleVec.x*0.5+0.5)*w, sy=(-this.bubbleVec.y*0.5+0.5)*h;
     el.hidden=false;
     if(el.textContent!==b.text)el.textContent=b.text;
     el.style.transform=`translate(${Math.round(sx)}px,${Math.round(sy)}px) translate(-50%,-100%)`;
     el.style.opacity=b.ttl<0.5?String(Math.max(0,b.ttl/0.5).toFixed(2)):'1';
    }
   }

   // 3Dプロップ同期
   this.props3d?.sync(f.traps,f.vehicles,g.zombies,g.pos,f.sneaking&&!mounted,f.stealthTarget,dt,{
    encounters:f.encounters,gadgets:f.gadgets,structures:f.structures,houses:f.houses,
    night:dn.night,lightOn:this.lightOn,stealthMul,prone:f.stance==='prone'&&!mounted,inTallGrass
   });

   // 徒歩移動の実距離を積算して脚力（athletics）を育成（乗物中は対象外）
   if(f.growth){
    const acc=this._moveDistAcc||(this._moveDistAcc={normal:0,sneak:0});
    const prev=this._movePrev;
    if(prev&&!mounted){
     const d=Math.hypot(g.pos.x-prev.x,g.pos.z-prev.z);
     if(d>0.005&&d<2.5)acc[f.sneaking?'sneak':'normal']+=d;
    }
    this._movePrev={x:g.pos.x,z:g.pos.z};
    for(const k of MOVE_GROWTH_KEYS){
     for(let n=0;n<4&&acc[k]>=MOVE_XP_CHUNK;n++){
      acc[k]-=MOVE_XP_CHUNK;
      const mv=awardMoveGrowth(f.growth,MOVE_XP_CHUNK,k==='sneak');
      if(!mv.athRes.leveledUp&&!mv.stealthRes.leveledUp)continue;
      f.growthDirty=true;
      for(const label of mv.leveled)g.hud?.kill?.(`${label}！`,false,{zr:true});
      if(mv.stealthRes.leveledUp){
       if(mv.stealthRes.oldLv<10&&mv.stealthRes.newLv>=10)g.hud?.banner?.('隠密フォーム進化：抜足','低重心・高速スニーク解放',{zr:true});
       else if(mv.stealthRes.oldLv<25&&mv.stealthRes.newLv>=25)g.hud?.banner?.('隠密フォーム進化：シノビ','無音滑走フォーム解放',{zr:true});
      }
     }
    }
   }
   // 近くに敵がいる状態でスニーク移動したときだけ隠密スキルが成長
   if(f.sneaking&&!mounted&&(Math.abs(rawInp.mx)>0.1||Math.abs(rawInp.my)>0.1)){
    const hasNearbyFoe=g.zombies.some(z=>z.alive&&!z.demo&&distance(z,g.pos)<18);
    if(hasNearbyFoe){
     const sr=gainXp(f.growth,'stats','stealth',dt*4);
     if(sr.leveledUp){
      f.growthDirty=true;g.hud?.kill?.(`${sr.label}！`,true,{zr:true});
      if(sr.oldLv<10&&sr.newLv>=10)g.hud?.banner?.('隠密フォーム進化：抜足','低重心・高速スニーク解放',{zr:true});
      else if(sr.oldLv<25&&sr.newLv>=25)g.hud?.banner?.('隠密フォーム進化：シノビ','無音滑走フォーム解放',{zr:true});
     }
    }
   }
   if(f.growthDirty&&!(this.growthSaveAt>now)){this.saveGrowth();this.growthSaveAt=now+5000;}
   // 新エリア到達（バイオームが変わった瞬間だけ 1 回バナーを出す。開始時は出さない）
   const biome=biomeAt(g.pos.x,g.pos.z);
   if(this.lastBiome==null){this.lastBiome=biome.id;}
   else if(biome.id!==this.lastBiome){this.lastBiome=biome.id;g.hud?.banner?.(biome.name,'新エリア到達',{zr:true});}
   f.night=dn.night;
   stepField(f,g,dt);if(f.reason){this.end();return;}
   if(this.natureAudio){
    const prevP=this._naturePrevPos;
    const playerSpeed=(prevP&&dt>0)?Math.hypot(g.pos.x-prevP.x,g.pos.z-prevP.z)/dt:0;
    this._naturePrevPos={x:g.pos.x,z:g.pos.z};
    const waterSrc=nearestWaterSoundSource(g.pos.x,g.pos.z,{river:g.map?.river,waterfalls:g.map?.waterfalls,pond:g.map?.pond,lakes:g.map?.lakes});
    this.natureAudio.setPaused(false);
    this.natureAudio.update(dt,{
     biome:biome.id,night:dn.night,time:f.time,playerSpeed,
     inTallGrass:Boolean(f.inTallGrass),sneaking:Boolean(f.sneaking&&!mounted),
     alertedCount:f.alertedCount||0,yaw:g.yaw||0,
     riverDist:waterSrc.riverDist,riverDirX:waterSrc.riverDirX,riverDirZ:waterSrc.riverDirZ,
     waterfallDist:waterSrc.waterfallDist,waterfallDirX:waterSrc.waterfallDirX,waterfallDirZ:waterSrc.waterfallDirZ,
     muted:Boolean(this.sfx?.muted),
    });
   }
   this.abBusShelter?.sync(f);this.abRoadOffice?.sync(f);this.treasureBoxes?.sync(f);this.weaponDrops?.sync(f);
   g.adaptQuality(elapsed);if(!(this.uiAt>now)){this.refresh(dn);this.uiAt=now+160;}
  }
  if(g.state==='title')this.actors.updatePlayer(dt);
  this.actors.updateEnemies(g.precisionFrozen?0:dt,{finish:fin});
  const kick=g.precisionKick;
  if(kick){
   const k=Math.exp(-kick.age*38);
   g.camera.position.x+=kick.x*k;g.camera.position.y+=kick.y*k;g.camera.position.z+=kick.z*k;
   kick.age+=dt;if(kick.age>.14)g.precisionKick=null;
  }
  const campPos=dn.night>0?findCampLight(f,g.pos):null;
  // ステルス暗殺のシネマアングルを先に評価し、演出専用の明かり（プレイ上のライト扱いではない）を
  // renderProfile へ渡す。this.lightOn は HUD／敵の視覚判定のため一切変更しない。
  let stealthLight=null;
  if(this.stealthCam&&(fin.active||this.stealthCam.blend>0)){
   const scAnchor=fin.target?{x:(g.pos.x+fin.target.x)/2,y:((g.pos.y||0)+(fin.target.y||0))/2+1.05,z:(g.pos.z+fin.target.z)/2}:undefined;
   const sc=stepStealthCamera(this.stealthCam,dt,{active:fin.active&&!fin.playerFree,progress:fin.progress,anchor:scAnchor,yaw:g.yaw});
   if(sc.blend>0&&sc.pos&&sc.lookAt){
    const scPos=clampStealthCamera(sc.pos,sc.lookAt,{walls:g.camCol||g.sCol,castShot,groundAt:(x,z)=>g.map?.terrain?g.map.terrain.heightAt(x,z):0,minHeight:1.45,wallMargin:0.28});
    const scB=Math.min(1,Math.max(0,sc.blend));
    const scNormalPos=g.camera.position.clone();
    const scNormalLook=g.camera.position.clone().add(g.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(10));
    g.camera.position.set(scNormalPos.x+(scPos.x-scNormalPos.x)*scB,scNormalPos.y+(scPos.y-scNormalPos.y)*scB,scNormalPos.z+(scPos.z-scNormalPos.z)*scB);
    g.camera.lookAt(scNormalLook.x+(sc.lookAt.x-scNormalLook.x)*scB,scNormalLook.y+(sc.lookAt.y-scNormalLook.y)*scB,scNormalLook.z+(sc.lookAt.z-scNormalLook.z)*scB);
    stealthLight={active:true,blend:scB,pos:{x:scPos.x,y:scPos.y,z:scPos.z},target:{x:sc.lookAt.x,y:sc.lookAt.y,z:sc.lookAt.z}};
   }
  }
  this.surfaces.update(dn.todPeriod);this.scenery.update(dt,dn,g.pos,g.camera);
  const safehouse=this.scenery.getSafehouseState?.()??null;
  this.renderProfile.update({clock:dn,lightOn:this.lightOn,night:dn.night,pos:g.pos,yaw:g.yaw,pitch:g.pitch,campPos,time:f.time,stealthLight,safehouse});
  g.render();
  if(kick){const k=Math.exp(-(kick.age-dt)*38);g.camera.position.x-=kick.x*k;g.camera.position.y-=kick.y*k;g.camera.position.z-=kick.z*k;}
 },
 destroy(){
  if(!this.alive)return;
  this.saveGrowth();
  clearTimeout(this.oriTimer);
  window.removeEventListener('orientationchange',this.onViewportResize);
  window.visualViewport?.removeEventListener('resize',this.onViewportResize);
  window.removeEventListener('pointerup',this.onHoldUp);
  window.removeEventListener('pointercancel',this.onHoldUp);
  window.removeEventListener('keydown',this.onKey,true);
  this.dock?.removeEventListener('pointerdown',this.onHoldDown);
  this.root.removeEventListener('click',this.click);
  this.restore?.();this.actors?.dispose();this.charVisuals?.dispose();this.props3d?.dispose();this.roadProps?.dispose();this.weaponDrops?.dispose();this.interiorProps?.dispose();this.scenery?.dispose();this.surfaces?.dispose();this.renderProfile?.dispose();this.landmarks?.dispose();
  this.abBusShelter?.dispose();this.abRoadOffice?.dispose();this.ruinFacades?.dispose();this.treasureBoxes?.dispose();this.natureAudio?.dispose();
  for(const mesh of this.knifeFlightMeshes?.values()??[])mesh.removeFromParent();
  for(const model of this.knifeModels?.values()??[]){
   const materials=new Set();
   model.traverse(mesh=>{if(mesh.isMesh){mesh.geometry.dispose();materials.add(mesh.material);}});
   for(const mat of materials)mat.dispose();
  }
  this.knifeModels=null;this.knifeFlightMeshes=null;this.stealthCam=createStealthCameraState();
  original.destroy.call(this);this.container.replaceChildren();if(active===this)active=null;
 }
});}
let active;
export default {prepare(){return Promise.all([original.prepare(),loadCss(new URL('../css/game.css?v=98',import.meta.url).href)]);},init(container,back){active?.destroy();active=createApp();if(typeof window!=='undefined')window.__zrApp=active;active.mount(container,back);},destroy(){active?.destroy();active=null;if(typeof window!=='undefined')window.__zrApp=null;}};
