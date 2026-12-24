// ④ Encounters: JSON state, seconds, XZ world, +heading rotates -Z toward +X.
// No browser, renderer, camera, timers, randomness globals or persistence required.
import {createWatch,stepWatch} from './town-watch.js';
import {stepDefense} from './town-defense.js';
import {newEvacuation,eject,hurtOnFoot,tickEvacuation,dockEvacuation} from './evacuation.js';
import {seatAim,seatWeapon} from './seat-aim.js';
import {impactHits} from './tank-impact.js';
import {CATALOG, DEFAULT_MARKERS, fieldSpawns} from './catalog.js';
export {CATALOG, MATERIAL_NAMES, DEFAULT_MARKERS, fieldSpawns} from './catalog.js';

const FRAME = 1/60;
const EMPTY = Object.freeze({});
const keys = ['main','secondary','special','interact'];
const bag = () => ({scrap:0,shell:0,coil:0});
const dist = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const clamp = (x,lo,hi) => Math.max(lo,Math.min(hi,x));
const finite = (n,def) => Number.isFinite(n) ? n : def;
const dec = (n,dt) => n <= dt + 1e-10 ? 0 : n-dt;
const validatePoint = p => {
  if(!Number.isFinite(p?.x)||!Number.isFinite(p?.z)) throw new TypeError('Expected finite {x,z}');
  return p;
};
const home = (s,p) => s.safeZones.some(zone=>dist(zone,p)<=zone.r);
const emit = (s,type,fields={}) => s.events.push({type, ...fields});
const profile = p => ({
  maxHp:clamp(Math.round(finite(p?.maxHp,100)),1,999),
  armor:String(p?.armor??'bare'), canChallengeLarge:p?.canChallengeLarge===true,
  front:p?.front??'none', impactMass:clamp(finite(p?.impactMass,6),1,40), bodyWidth:clamp(finite(p?.bodyWidth,1),.8,1.5),
  crewAttack:clamp(finite(p?.crew?.attack,1),.65,1.5),
  crewDefense:clamp(finite(p?.crew?.defense,1),.65,1.5),
  crewReload:clamp(finite(p?.crew?.reload,1),.55,1.5),
  crewSecondaryReload:clamp(finite(p?.crewSecondary?.reload,1),.55,1.5),
  crewLoading:clamp(finite(p?.crew?.loadingSupport,0),0,5)
});
const deck = () => Object.fromEntries(keys.map(k=>[k,false]));

function newEnemy({id,kind,x,z,heading=Math.PI},seed) {
  validatePoint({x,z});
  if(typeof id!=='string'||!id||!Object.hasOwn(CATALOG,kind)) throw new TypeError('Bad creature id/kind');
  let h=seed;
  for(const c of id) h=Math.imul(h^c.charCodeAt(0),16777619)>>>0;
  const b=CATALOG[kind];
  return {id,kind,size:b.size,x,z,homeX:x,homeZ:z,baseHeading:finite(heading,Math.PI),
    heading:finite(heading,Math.PI), phase:(h%62832)/10000,
    hp:b.hp,maxHp:b.hp,alert:false,pose:b.size==='large'?'distant':'rest',
    warn:0,recover:0,stun:0,flash:0,age:0,lift:0,
    openFor:0,beat:0,still:0,jump:0,thread:0,buried:false};
}

export function createEncounters({seed=20261215,markers=DEFAULT_MARKERS,spawns=fieldSpawns(markers),
    safeZones=[{...(markers.workshop??DEFAULT_MARKERS.workshop),r:18}],loadout={},townWatch=false,watchSeed=seed,defense=null}={}) {
  if(new Set(spawns.map(a=>a.id)).size!==spawns.length) throw new TypeError('Duplicate creature id');
  const kit=profile(loadout);
  return {watch:defense?null:(townWatch?createWatch(watchSeed):null),defense,schema:1,seed:seed>>>0,frame:0,fraction:0,queued:deck(),previous:deck(),events:[],
    safeZones:safeZones.map(a=>{validatePoint(a);if(!Number.isFinite(a.r)||a.r<=0)throw new TypeError('Invalid safe zone');return {x:a.x,z:a.z,r:a.r}}),
    loadout:kit,hp:kit.maxHp,maxHp:kit.maxHp,charge:1,mainCD:0,secondaryCD:0,grace:0,
    evacuation:newEvacuation(),enemies:spawns.map(a=>newEnemy(a,seed>>>0)),drops:[],cargo:bag(),deliveries:0,wasHome:true};
}

export function setLoadout(s,loadout) {
  const kit=profile(loadout);
  s.hp=s.hp===s.maxHp?kit.maxHp:Math.min(s.hp,kit.maxHp);
  s.maxHp=kit.maxHp; s.loadout=kit;
  return s.loadout;
}
export function actionCircle(player) {
  validatePoint(player);
  const a=finite(player.heading,0);
  return {x:player.x+Math.sin(a)*11,z:player.z-Math.cos(a)*11,r:11};
}
function clear(hooks,p,to,eye=1) {
  if(typeof hooks.canSee!=='function') return true;
  const height=(a)=>finite(hooks.heightAt?.(a.x,a.z),0);
  return Boolean(hooks.canSee(p.x,height(p)+1.8,p.z,to.x,height(to)+eye,to.z));
}
function lineClear(p,e,hooks) {
  const b=CATALOG[e.kind];
  return dist(p,e)<=({small:148,medium:310,large:2200})[b.size]&&clear(hooks,p,e,b.eye+e.lift);
}
function sight(p,e,hooks) {return !e.buried&&lineClear(p,e,hooks)}
function disguised(e,p) {
  const b=CATALOG[e.kind];
  return b.behavior==='mimic'&&dist(e,p)>b.notice;
}
function sealed(e) {
  if(e.stun>0||e.openFor>0)return false;
  switch(CATALOG[e.kind].behavior){
    case 'latch': return e.age%3<1.5;
    case 'rune': return true;
    case 'chord': return e.age%1.8<.95;
    default: return false;
  }
}
function inRing(e,c) { return dist(e,c)<=c.r+1e-7; }
// Extra pickup margin is measured in seconds of travel; stationary reach stays at 6 m.
// The same policy backs hints, drive-by collection and manual pickup.
export function salvageReach(speed) {
  return 6+Math.min(2.4,Math.abs(finite(speed,0))*.11);
}
function nearestDrop(s,p,hooks) {
  let drop=null,best=salvageReach(p.speed);
  for(const d of s.drops){
    const distance=dist(p,d);
    if(distance<=best&&clear(hooks,p,d,.7)) {best=distance;drop=d}
  }
  return drop;
}
export function claimLoot(s,player,hooks=EMPTY) {
  validatePoint(player);
  const d=s.hp>0&&nearestDrop(s,player,hooks);
  if(!d||hooks.rememberLoot?.(d,player)===false) return null;
  for(const [k,v] of Object.entries(d.materials)) s.cargo[k]+=v;
  s.drops.splice(s.drops.indexOf(d),1);
  emit(s,'claimed',{id:d.id,materials:{...d.materials}});
  return {...d.materials};
}
// Preview the same load returnCargo may clear, for returns needing a durable receipt.
export function peekReturnCargo(s,player) {
  validatePoint(player);
  return home(s,player)?{...s.cargo}:null;
}
// At the workshop only. Unclaimed caches stay on the ground, even after a breakdown.
export function returnCargo(s,player) {
  const cargo=peekReturnCargo(s,player);
  if(!cargo)return null;
  const delivery=Object.values(cargo).some(x=>x>0);
  if(delivery){
    s.deliveries++;
    s.enemies=s.enemies.map(e=>e.townRaider||e.hp>0||s.drops.some(d=>d.enemyId===e.id)?e:
      newEnemy({id:e.id,kind:e.kind,x:e.homeX,z:e.homeZ,heading:e.baseHeading},s.seed+s.deliveries));
    emit(s,'delivered',{materials:{...cargo}});
  }
  const repaired=dockEvacuation(s.evacuation);
  if(repaired)emit(s,'partner_repaired');
  s.cargo=bag();s.hp=s.maxHp;s.charge=1;
  s.mainCD=s.secondaryCD=s.grace=0;
  return cargo;
}

function strike(s,e) {
  const b=CATALOG[e.kind];
  if(b.size==='large'&&!s.loadout.canChallengeLarge) {emit(s,'tooLarge',{id:e.id});return}
  if(sealed(e)) {emit(s,'closed',{id:e.id});return}
  let amount=b.behavior==='chord'?2:1;
  if(b.behavior==='unwind'){
    e.thread=(e.thread+1)%3;
    if(e.thread){emit(s,'thread',{id:e.id,count:e.thread});return}
    amount=3;
  }
  if(b.behavior==='juke'&&!e.stun) e.jump=.5;
  damageCreature(s,e,Math.round(amount*s.loadout.crewAttack*100)/100);
}
function damageCreature(s,e,amount,impact=null){
  const b=CATALOG[e.kind],previousHp=e.hp;
  e.hp=Math.max(0,Math.round((e.hp-amount)*100)/100);e.flash=.18;e.still=0;
  if(impact)emit(s,'tank_impact',{id:e.id,amount,x:e.x,z:e.z,retain:impact.retain,crushed:e.hp<=0});
  else emit(s,'pulse',{id:e.id,hp:e.hp,amount,x:e.x,z:e.z,lift:e.lift,eye:b.eye});
  if(b.behavior==='bloom'&&previousHp>4&&e.hp<=4)emit(s,'bloom',{id:e.id});
  if(e.townRaider){if(s.watch)s.watch.playerHits++;if(s.defense&&e.defense)s.defense.playerHits++;}
  if(e.hp>0)return;
  e.pose='down';
  if(e.townRaider){if(impact)emit(s,'ram_shatter',{enemyId:e.id,dx:impact.dx,dz:impact.dz});return;} // no repeatable defence loot
  const d={id:'drop:'+e.id+':'+s.deliveries,enemyId:e.id,x:e.x,z:e.z,materials:{...b.materials}};
  s.drops.push(d);
  emit(s,'drop',{id:d.id,enemyId:e.id,materials:{...d.materials},...(impact?{driveImpact:{dx:impact.dx,dz:impact.dz}}:{})});
}
function pickFocus(p,hooks,choices,c,canAffect) {
  if(p.aim)return seatAim(p.aim,choices,hooks.heightAt??(()=>0),e=>CATALOG[e.kind].eye,canAffect);
  return choices.filter(e=>inRing(e,c)).sort((a,b)=>dist(a,c)-dist(b,c))[0]??null;
}
function abilities(s,p,i,hooks) {
  if(!(i.main||i.secondary||i.special)) return;
  const c=actionCircle(p);
  const choices=s.enemies.filter(e=>e.hp>0&&(!p.townSeat||e.townRaider)&&dist(e,p.townSeat?p.aim.origin:p)<=23&&!disguised(e,p)&&sight(p,e,hooks));
  const canAffect=e=>e.size!=='large'||s.loadout.canChallengeLarge;
  const focus=pickFocus(p,hooks,choices,c,canAffect);
  function delay(e,t){
    e.stun=t;e.warn=0;e.recover=0;e.jump=0;
    if(CATALOG[e.kind].behavior==='rune')e.openFor=3.2;
    emit(s,'dazed',{id:e.id,duration:t});
  }
  if(i.special&&s.charge>0){
    const nearby=choices.filter(e=>dist(e,p)<=17&&canAffect(e));
    if(nearby.length){
      s.charge--;emit(s,'special',{count:nearby.length});
      for(const e of nearby)delay(e,3.5);
    }
  }
  const stopReady=!!(focus&&canAffect(focus)&&focus.stun===0);
  // The secondary seat fires whenever it is pressed off cooldown, target or
  // not. Every shot shows its own small visual; only a usable target receives
  // the existing stun. Holding keeps firing at the existing reload interval.
  if(i.secondary&&s.secondaryCD===0){
    s.secondaryCD=2.3*s.loadout.crewSecondaryReload;
    emit(s,'secondary_fx',{aim:p.aim??null});
    if(stopReady)delay(focus,1.25);
  }
  if(i.main&&s.mainCD===0){
    s.mainCD=.30*s.loadout.crewReload*(1-.035*s.loadout.crewLoading);
    const a=p.aim;
    emit(s,'main_fx',{aim:a??null,target:focus&&{id:focus.id,x:focus.x,z:focus.z,lift:focus.lift,eye:CATALOG[focus.kind].eye}});
    if(focus)strike(s,focus);
  }
}

// Movement is confined to a small patch around each spawn. Obstacles are owned by the field.
function roam(e,b,dt,hooks,p) {
  let x=e.homeX,z=e.homeZ,speed=10;
  const t=e.age;
  switch (b.behavior) {
    case 'skip':
      x+=4*Math.sin(t*1.85);z+=1.3*Math.sin(t*3.7);
      e.lift=Math.abs(Math.sin(t*3.7))*.95;
      break;
    case 'graze':
      x+=Math.sin(t*1.35)*.55;
      break;
    case 'glide':
      x+=6*Math.sin(t*1.4+e.phase);z+=3*Math.cos(t*1.4+e.phase);
      e.lift=1.8+.5*Math.cos(t*2.8);break;
    case 'juke':
      if(e.jump){
        x+=(e.hp%2?1:-1)*5;
        e.lift=Math.sin(e.jump*Math.PI*2)*1.6;
        speed=18;
      }else speed=2;
      break;
    case 'burrow':
      if(!e.buried)return;
      x+=Math.sin(t*2.4+e.phase)*4;z+=Math.cos(t*2.4+e.phase);break;
    case 'flee': {
      const d=dist(e,p);
      if(d<14){
        const n=8/Math.max(d,.001);
        x+=(e.x-p.x)*n;z+=(e.z-p.z)*n;
      }
      e.lift=.5+.35*Math.cos(t*5);speed=d<14?4.3:1.2;break;
    }
    case 'wander':
      x+=8*clamp(1.45*Math.sin(t*.92),-1,1);
      z+=Math.sin(t*1.84);speed=6.5;break;
    case 'bloom':
      if(e.hp>e.maxHp/2)return;
      x+=4*Math.sin(t*2.4);e.lift=.3*(1+Math.cos(t*4.8));break;
    case 'soar':
      x+=9*Math.sin(t*.39);z+=Math.sin(t*.78)*3;
      e.lift=7+4*Math.cos(t*.7);speed=3.8;break;
    default: return;
  }
  const dx=x-e.x,dz=z-e.z,length=Math.hypot(dx,dz);
  const n=length<.001?0:Math.min(1,dt*speed/length);
  x=e.x+dx*n;z=e.z+dz*n;
  if(!hooks.isBlocked?.(x,z,b.radius)){e.x=x;e.z=z}
}
function support(s,e,b,dt,hooks,p) {
  e.beat=dec(e.beat,dt);e.still+=dt;
  let target;
  if(b.behavior==='refresh'&&!e.beat&&e.still>=2&&e.hp<e.maxHp){
    target=e;
  }else if(b.behavior==='mend'&&!e.beat&&e.age>1){
    target=s.enemies.find(other=>other!==e&&other.hp>0&&other.hp<other.maxHp&&
      other.size!=='large'&&dist(e,other)<15&&sight(e,other,hooks)&&sight(p,other,hooks));
  }
  if(target){
    target.hp++;e.beat=b.behavior==='mend'?2.5:1.1;
    emit(s,'restored',{id:e.id,recipient:target.id,hp:target.hp});
  }
}
function updateEnemy(s,e,p,dt,inside,hooks) {
  const b=CATALOG[e.kind],d=dist(e,p);
  e.flash=dec(e.flash,dt);e.stun=dec(e.stun,dt);e.recover=dec(e.recover,dt);
  e.openFor=dec(e.openFor,dt);e.jump=dec(e.jump,dt);
  const engaged=!inside&&(s.hp>0||s.evacuation.mode==='foot')&&d<=b.notice&&lineClear(p,e,hooks);
  e.lift=0;
  if(!engaged){
    if(e.alert&&d<=b.notice+5&&sight(p,e,hooks))emit(s,'escaped',{id:e.id});
    e.alert=false;e.age=0;e.warn=0;e.recover=0;e.pose=b.size==='large'?'distant':'rest';
    e.heading=e.baseHeading;e.buried=false;return;
  }
  if(!e.alert) { e.alert=true;emit(s,b.size==='large'?'warning':'encounter',{id:e.id}) }
  e.age+=dt;
  e.heading=Math.atan2(p.x-e.x,e.z-p.z);
  if(e.stun>0){e.pose='dazed';return}
  if(e.recover>0){e.pose='open';return}
  if(b.behavior==='burrow'){
    e.buried=e.age%3.6>=2.08;
    if(e.buried){e.pose='buried';e.warn=0;roam(e,b,dt,hooks,p);return}
  }
  support(s,e,b,dt,hooks,p);
  const reach=b.behavior==='bloom'&&e.hp<=4?b.reach+2:b.reach;
  if(d>reach||e.jump>0){
    e.warn=0;e.pose=b.size==='large'?'alert':'roam';roam(e,b,dt,hooks,p);return;
  }
  if(!e.warn){e.warn=b.windup;e.pose='windup';emit(s,'windup',{id:e.id});return}
  e.warn=dec(e.warn,dt);
  if(e.warn>0)return;
  e.recover=b.rest;e.pose='open';
  if(s.evacuation.mode==='foot'){
    const wasStranded=s.evacuation.robot.status==='stranded';
    const hit=hurtOnFoot(s.evacuation,b.loss,b.size,p);
    if(hit){
      emit(s,'foot_hurt',{id:e.id,loss:hit.damage,hp:hit.hp});
      if(hit.stranded&&!wasStranded)emit(s,'partner_stranded');
      if(hit.down)emit(s,'foot_down');
    }
    return;
  }
  if(s.grace>0||s.evacuation.mode!=='vehicle')return;
  const loss=Math.max(1,Math.round(b.loss/s.loadout.crewDefense));
  s.hp=Math.max(0,s.hp-loss);s.grace=.8;
  emit(s,'hurt',{id:e.id,loss,hp:s.hp});
  if(!s.hp&&eject(s.evacuation,p))emit(s,'breakdown');
}
function stepTownDefense(s,p){
 const field=id=>s.enemies.find(e=>e.id===id);
 const api={
  spawn(spec){
   const e=newEnemy(spec,s.defense.seed);e.townRaider=true;e.defense=true;
   e.hp=e.maxHp=spec.hp;e.alert=true;e.pose='roam';s.enemies.push(e);return e.id;
  },
  remove(){for(let i=s.enemies.length-1;i>=0;i--)if(s.enemies[i].defense)s.enemies.splice(i,1);},
  hp(id){return field(id)?.hp??0;},
  damage(id,n){const e=field(id);if(!e)return;e.hp=Math.max(0,Math.round((e.hp-n)*100)/100);e.flash=.18;e.still=0;if(!e.hp)e.pose='down';},
  move(id,x,z,lift){const e=field(id);if(!e)return;e.x=x;e.z=z;e.homeX=x;e.homeZ=z;e.lift=lift??0;e.alert=true;e.pose='roam';},
  emit(type,data){emit(s,type,data);}
 };
 stepDefense(s.defense,FRAME,{inTown:Math.hypot(p.x,p.z)<43,pause:false,api});
}
// The current seat owns the weapon action. Explicit seat states cannot borrow
// another seat's shot, and driving exposes none. Callers that predate seat
// state (no crewView) keep the low-level raw action contract for legacy tests.
function seatFireInput(p,i){
  if(p.townSeat)return {main:!!i.main};
  if(p.crewView===undefined)return i;
  const weapon=seatWeapon(p.crewView);
  if(weapon==='main')return {main:!!i.main};
  if(weapon==='secondary')return {secondary:!!i.secondary};
  return {};
}
function simulate(s,p,i,hooks) {
  s.frame++;
  s.mainCD=dec(s.mainCD,FRAME);s.secondaryCD=dec(s.secondaryCD,FRAME);s.grace=dec(s.grace,FRAME);
  tickEvacuation(s.evacuation,FRAME,p,hooks.isBlocked);
  const inside=home(s,p);
  if(inside!==s.wasHome){s.wasHome=inside;emit(s,inside?'home':'depart')}
  if(s.watch)stepWatch(s.watch,s.enemies,p,FRAME,newEnemy,(k,v)=>emit(s,k,v));
  if(s.defense)stepTownDefense(s,p);
  const fire=seatFireInput(p,i);
  if((s.hp>0&&!inside)||p.townSeat)abilities(s,p,p.townSeat?{main:!!fire.main}:fire,hooks);
  for(const e of s.enemies)if(e.hp>0&&!e.townRaider)updateEnemy(s,e,p,FRAME,inside,hooks);
  if(i.interact&&!p.townSeat)claimLoot(s,p,hooks);
}
export function tick(s,seconds,player,actions=EMPTY,hooks=EMPTY) {
  validatePoint(player);
  s.events=[];
  if(s.hp>0&&s.evacuation.mode==='vehicle'&&!home(s,player)){
    const reachable=e=>Math.abs((hooks.heightAt?.(e.x,e.z)??0)-(hooks.heightAt?.(player.x,player.z)??0))<1.4&&clear(hooks,player,e,.7);
    for(const hit of impactHits(player.travelFrom,player,seconds,s.loadout,s.enemies,CATALOG,reachable))damageCreature(s,hit.enemy,hit.amount,hit);
  }
  s.fraction+=clamp(finite(seconds,0),0,.25);
  if(seconds>0&&Number.isFinite(seconds)) for(const k of keys){
    if(actions[k]&&!s.previous[k])s.queued[k]=true;
    s.previous[k]=Boolean(actions[k]);
  }
  while(s.fraction+1e-10>=FRAME){
    s.fraction=Math.max(0,s.fraction-FRAME);
    const i={pressed:{}};
    for(const k of keys){i.pressed[k]=!!s.queued[k];i[k]=s.queued[k]||(k!=='special'&&!!actions[k]);s.queued[k]=false}
    simulate(s,player,i,hooks);
  }
  return encounterView(s,player,hooks);
}

export function encounterView(s,p,hooks=EMPTY) {
  validatePoint(p);
  const circle=actionCircle(p),atHome=home(s,p);
  const bound=[38,132,255][clamp(Math.trunc(finite(hooks.tier,0)),0,2)];
  const enemies=s.enemies.filter(e=>e.hp>0).map(e=>{
    const visible=sight(p,e,hooks),distance=dist(p,e),b=CATALOG[e.kind];
    return {id:e.id,townRaider:!!e.townRaider,kind:e.kind,name:b.name,size:e.size,x:e.x,z:e.z,heading:e.heading,
      hp:e.hp,maxHp:e.maxHp,pose:disguised(e,p)?'relic':e.pose,flash:e.flash,lift:e.lift,warn:e.warn,
      sealed:sealed(e),thread:e.thread,bloom:b.behavior==='bloom'&&e.hp<=4,disguised:disguised(e,p),
      alert:e.alert&&visible,visible,distance,detail:visible&&distance<=bound,
      inCircle:visible&&!disguised(e,p)&&inRing(e,circle)&&!atHome&&s.hp>0,
      protected:e.size==='large'&&!s.loadout.canChallengeLarge};
  });
  const focus=(atHome||s.hp<=0)&&!p.townSeat?null:pickFocus(p,hooks,enemies.filter(e=>e.visible&&!e.disguised&&(!p.townSeat||e.townRaider)&&(p.townSeat?dist(e,p.aim.origin):e.distance)<=23),circle,e=>!e.protected);
  const drops=s.drops.map(d=>({...d,materials:{...d.materials},visible:dist(d,p)<=90&&clear(hooks,p,d,.7)}));
  const canClaim=s.hp>0&&!!nearestDrop(s,p,hooks);
  const threat=enemies.find(e=>e.alert&&(e.pose==='windup'||e.protected));
  const near=enemies.find(e=>e.alert);
  const loaded=Object.values(s.cargo).some(x=>x>0);
  const hint=s.evacuation.mode==='down'?'動けない。工房へ救援を頼もう。':s.evacuation.mode==='foot'?'車体大破。徒歩で工房へ戻ろう。':
    atHome?(loaded?'素材を工房へ渡せます。':'準備ができたら外へ。'):
    threat?.protected?'巨獣の縄張り。距離を取ろう。':
    canClaim?'回収で荷台へ。':threat?'金色の予兆。副で止めるか、離れよう。':
    focus?CATALOG[focus.kind].tip:
    drops.some(d=>d.visible)?'光る素材に近づいて回収。':
    loaded?'荷台に素材あり。工房へ帰ろう。':
    near?(p.crewView===undefined||seatWeapon(p.crewView)?'前の輪に入ると主が使える。':'走行中は撃てない。席を替えると射撃できる。'):'谷を越えて小さな鉄喰いを探そう。';
  return {enemies,drops,hp:s.hp,maxHp:s.maxHp,disabled:s.hp<=0,cargo:{...s.cargo},circle,
    evacuation:{...s.evacuation,robot:{...s.evacuation.robot},wreck:s.evacuation.wreck&&{...s.evacuation.wreck}},
    focus,canClaim,atHome,events:s.events.map(x=>({...x})),hint,
    charge:s.charge,mainCD:s.mainCD,secondaryCD:s.secondaryCD};
}
