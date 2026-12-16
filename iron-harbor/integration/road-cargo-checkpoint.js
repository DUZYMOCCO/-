import {RELAY} from '../03_field/linebox.js';
import {ROUTES} from '../03_field/survey.js';
import {timberCargoResumePoint} from '../03_field/fast-travel.js';
import {heightAt,terrainAt} from '../03_field/world.js';

// A private extension of the existing workshop payload. Keep old formats,
// unrelated cargo, staged excavation, and destination/pose saves unchanged.
const tracked=Object.freeze({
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
export function pendingRoadTicket(save,kit,id){
  const ticket=read(save)[id];
  return ticket&&Object.hasOwn(tracked,id)&&!(id==='linebox'&&kit?.spentRoadSpool===ticket)?ticket:null;
}
export function rememberRoadCargo(save,kit,id,ticket){
  if(!Object.hasOwn(tracked,id)||!validTicket(ticket)||pendingRoadTicket(save,kit,id))return save;
  return {...save,revision:save.revision+1,roadCargo:{version:1,tickets:{...read(save),[id]:ticket}}};
}
export function restoreRoadCargo(save,kit,state){
  for(const id of keys)if(pendingRoadTicket(save,kit,id)){
    state.cargoGoods[tracked[id].good]=1;
    const arr=id==='linebox'?state.excavated:state.sourced;
    if(!arr.includes(id))arr.push(id);
  }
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
export const roadCargoReturned=(save,kit,goods)=>keys.filter(id=>
  pendingRoadTicket(save,kit,id)&&Object.hasOwn(goods??{},tracked[id].good)&&goods[tracked[id].good]===1);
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
