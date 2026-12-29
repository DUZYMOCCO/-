import {RELAY} from '../03_field/linebox.js';
import {ROUTES} from '../03_field/survey.js';
import {timberCargoResumePoint} from '../03_field/fast-travel.js';
import {bounds,byId,heightAt,terrainAt} from '../03_field/world.js';
import {CATALOG,fieldSpawns} from '../04_encounters/catalog.js';

import {RUBBLE_SALVAGE_ID,RUBBLE_SALVAGE_MATERIALS} from '../docs/regions-20261226/rubble/private-rubble-r180/rubble-road-arrival.js';

// A private extension of the existing workshop payload. Keep old formats,
// unrelated cargo, staged excavation, and destination/pose saves unchanged.
const tracked=Object.freeze({
  salvage:Object.freeze({type:'salvage',good:byId.salvage.good}),
  timber:Object.freeze({type:'town',good:ROUTES.timber.good}),
  linebox:Object.freeze({type:'cache',good:RELAY.good})
});
const keys=Object.keys(tracked);
const validTicket=t=>typeof t==='string'&&/^[0-9a-zA-Z:.-]{1,110}$/.test(t);
const read=save=>{
  const old=save?.roadCargo;
  return old?.version===1
    ?Object.fromEntries(keys.filter(k=>Object.hasOwn(old.tickets??{},k)&&validTicket(old.tickets[k])).map(k=>[k,old.tickets[k]]))
    :{};
};
export function checkpointKind(type,marker){
  const id=marker?.id;
  return typeof id==='string'&&Object.hasOwn(tracked,id)&&tracked[id].type===type&&tracked[id].good===marker.good?id:null;
}
// The starter pile gives two pieces. A portable forge can spend either or both.
export function pileRemaining(save,kit){
  const ticket=read(save).salvage;
  if(!ticket)return 0;
  const spent=kit?.spentStarterPile;
  if(spent?.ticket!==ticket)return 2;
  return Number.isInteger(spent.count)&&spent.count>=0&&spent.count<=2?2-spent.count:0;
}
export function spendPile(nextKit,currentKit,save,amount){
  const remaining=pileRemaining(save,currentKit);
  if(!Number.isInteger(amount)||amount<=0||amount>remaining)return nextKit;
  return {...nextKit,spentStarterPile:{ticket:read(save).salvage,count:2-remaining+amount}};
}
export function pendingRoadTicket(save,kit,id){
  if(id==='salvage'&&!pileRemaining(save,kit))return null;
  const ticket=read(save)[id];
  return ticket&&Object.hasOwn(tracked,id)&&!(id==='linebox'&&kit?.spentRoadSpool===ticket)?ticket:null;
}
export function rememberRoadCargo(save,kit,id,ticket){
  if(!Object.hasOwn(tracked,id)||!validTicket(ticket)||pendingRoadTicket(save,kit,id))return save;
  return {...save,revision:save.revision+1,roadCargo:{version:1,tickets:{...read(save),[id]:ticket}}};
}
export function restoreRoadCargo(save,kit,state){
  for(const id of keys)if(pendingRoadTicket(save,kit,id)){
    if(id==='salvage')state.cargo=pileRemaining(save,kit);
    else state.cargoGoods[tracked[id].good]=1;
    const arr=id==='linebox'?state.excavated:state.sourced;
    if(!arr.includes(id))arr.push(id);
  }
}
export function resumePileRun(save,kit,state){
  if(!pileRemaining(save,kit))return false;
  const x=byId.salvage.x,z=byId.salvage.z+3;
  Object.assign(state,{x,z,y:heightAt(x,z),heading:Math.PI,surface:terrainAt(x,z).type,
    speed:0,steering:0,drift:0,turnTarget:null,atHome:false,departed:true,passed:true,
    stage:'return',trip:1,hold:null,destination:'home',fastTravelDockPending:false});
  return true;
}
// A reload with resin cannot teleport an undelivered road-only load back to
// the workshop. Resume at its already verified town departure point, not an
// arbitrary persisted position. On-road progress is deliberately not saved.
export function resumeResinRun(save,kit,state){
  if(!pendingRoadTicket(save,kit,'timber'))return false;
  const p=timberCargoResumePoint();
  if(!p)return false;
  Object.assign(state,p,{
    y:heightAt(p.x,p.z),surface:terrainAt(p.x,p.z).type,speed:0,steering:0,drift:0,turnTarget:null,
    atHome:false,departed:true,passed:true,stage:'return',trip:1,hold:null,destination:null,
    fastTravelDockPending:false
  });
  return true;
}
// Deleting the tickets is part of the same persisted workshop payload as
// the inventory award. No separate marker to clear after a successful write.
export const roadCargoReturned=(save,kit,goods,looseQuantity=0)=>keys.filter(id=>
  pendingRoadTicket(save,kit,id)&&(id==='salvage'?looseQuantity===pileRemaining(save,kit):
    Object.hasOwn(goods??{},tracked[id].good)&&goods[tracked[id].good]===1));
export function removeReturnedRoadCargo(next,ids){
  if(!ids.length)return next;
  const tickets=read(next);
  for(const id of ids)delete tickets[id];
  if(Object.keys(tickets).length)return {...next,roadCargo:{version:1,tickets}};
  const {roadCargo,...kept}=next;return kept;
}
export function consumeRoadSpool(nextKit,currentKit,save){
  const ticket=pendingRoadTicket(save,currentKit,'linebox');
  return ticket?{...nextKit,spentRoadSpool:ticket}:nextKit;
}

// Previously collected regular creatures only: unclaimed drops, raids and
// non-material scenery retain the ordinary scene lifecycle.
const sources=new Map(fieldSpawns().map(x=>[x.id,CATALOG[x.kind].materials]));
sources.set(RUBBLE_SALVAGE_ID,RUBBLE_SALVAGE_MATERIALS);
export const rubbleSalvageAvailable=profile=>profile?.rubbleSalvageRecovered!==true&&
  !(readEncounter(profile)?.ids.includes(RUBBLE_SALVAGE_ID));
const lootKeys=['scrap','shell','coil'];
const empty=()=>({scrap:0,shell:0,coil:0});
const validNumber=n=>Number.isFinite(n);
const validPose=p=>p&&validNumber(p.x)&&validNumber(p.z)&&validNumber(p.heading)&&
  Math.abs(p.heading)<=2*Math.PI&&p.x>=bounds.x0&&p.x<=bounds.x1&&p.z>=bounds.z0&&p.z<=bounds.z1;
function readEncounter(profile){
  const row=profile?.encounterCargo;
  return row&&Number.isSafeInteger(row.batch)&&row.batch>0&&Array.isArray(row.ids)&&row.ids.length>0&&
    row.ids.length<=sources.size&&row.ids.every(id=>sources.has(id))&&new Set(row.ids).size===row.ids.length&&validPose(row.checkpoint)?row:null;
}
function amount(row){
  const out=empty();
  for(const id of row?.ids??[])for(const k of lootKeys)out[k]+=sources.get(id)[k]??0;
  return out;
}
function spent(kit,row,totals){
  const mark=kit?.encounterCargoSpent;
  return row&&mark?.batch===row.batch&&lootKeys.every(k=>Number.isSafeInteger(mark[k])&&mark[k]>=0&&mark[k]<=totals[k])?mark:null;
}
export function rememberEncounterCargo(profile,drop,player){
  const value=sources.get(drop.enemyId);
  if(!value)return profile; // Non-regular sources are not changed by this checkpoint.
  if(drop.enemyId===RUBBLE_SALVAGE_ID&&!rubbleSalvageAvailable(profile))return null;
  const row=readEncounter(profile);
  if(row?.ids.includes(drop.enemyId)||!validPose(player)||!lootKeys.every(k=>(value[k]??0)===(drop.materials?.[k]??0)))return null;
  const checkpoint={x:player.x,z:player.z,heading:player.heading};
  return {...profile,revision:profile.revision+1,
    encounterCargo:{batch:row?.batch??profile.revision+1,ids:[...(row?.ids??[]),drop.enemyId],checkpoint}};
}
export function remainingEncounterCargo(profile,kit){
  const row=readEncounter(profile),total=amount(row),use=spent(kit,row,total);
  if(use)for(const k of lootKeys)total[k]-=use[k];
  return total;
}
export function restoreEncounterCargo(profile,kit,battle){
  const row=readEncounter(profile);
  if(!row)return;
  for(const e of battle.enemies)if(row.ids.includes(e.id)){e.hp=0;e.pose='down';}
  const left=remainingEncounterCargo(profile,kit);
  for(const k of lootKeys)battle.cargo[k]+=left[k];
}
export function resumeEncounterCargo(profile,kit,host){
  const row=readEncounter(profile);
  if(!row||!Object.values(remainingEncounterCargo(profile,kit)).some(n=>n>0))return false;
  let {x,z,heading}=row.checkpoint;
  if(Math.hypot(x,z)<=byId.home.r)return false;
  // A fence or other reset breakable may now occupy the saved footprint.
  const clear=(X,Z)=>X>=bounds.x0&&X<=bounds.x1&&Z>=bounds.z0&&Z<=bounds.z1&&
    !host.isBlocked(X,Z,1.75,{treads:true,ignoreRails:true});
  if(!clear(x,z)){
    const p=[[0,4],[0,-4],[4,0],[-4,0],[0,8],[0,-8],[8,0],[-8,0]]
      .map(([dx,dz])=>[x+dx,z+dz]).find(([X,Z])=>Math.hypot(X,Z)>byId.home.r&&clear(X,Z));
    if(!p)return false;
    [x,z]=p;
  }
  Object.assign(host.state,{x,z,y:host.heightAt(x,z),heading,surface:host.terrainAt(x,z).type,
    speed:0,steering:0,drift:0,turnTarget:null,hold:null,atHome:false,departed:true,passed:true,
    stage:'return',trip:1,destination:'home',fastTravelDockPending:false});
  return true;
}
export const hasEncounterCargo=profile=>readEncounter(profile)!==null;
export function depositEncounterCargo(profile){
  const row=readEncounter(profile);
  if(!row)return profile;
  const {encounterCargo,...kept}=profile;
  return row.ids.includes(RUBBLE_SALVAGE_ID)?{...kept,rubbleSalvageRecovered:true}:kept;
}
export function spendEncounterCargo(nextKit,kit,profile,carried,used,defense){
  const row=readEncounter(profile);
  if(!row)return nextKit;
  const totals=amount(row),usedBefore=spent(kit,row,totals),left=remainingEncounterCargo(profile,kit);
  // Ordinary drops are spent before town-defense cargo (the existing policy).
  const deltas=Object.fromEntries(lootKeys.map(k=>[k,Math.min(left[k],Math.max(0,used[k]-
    Math.max(0,carried[k]-left[k]-(defense[k]??0))))]));
  if(!lootKeys.some(k=>deltas[k]>0))return nextKit;
  const tally=Object.fromEntries(lootKeys.map(k=>[k,(usedBefore?.[k]??0)+deltas[k]]));
  return {...nextKit,encounterCargoSpent:{batch:row.batch,...tally}};
}
