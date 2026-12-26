import {byId} from '../03_field/world.js';

const key='metal-tank-trial-20261226:relic-cargo:v1';
const pendingValue='relay-pending:1';
const record=byId.relay;
const owned=workshop=>workshop.garage.includes('skiff');

export function rememberRelicCargo(storage){
  try{
    if(storage?.getItem(key)===pendingValue)return true;
    storage?.setItem(key,pendingValue);
    return storage?.getItem(key)===pendingValue;
  }catch{return false;}
}

export function restoreRelicCargo(storage,field,workshop){
  if(owned(workshop))return false;
  let pending=false;
  try{pending=storage?.getItem(key)===pendingValue;}catch{}
  if(!pending)return false;
  if(!field.excavated.includes(record.id))field.excavated.push(record.id);
  field.cargoGoods[record.good]=1;
  return true;
}

export function clearRegisteredRelicCargo(storage,workshop,saved){
  // The successfully written existing garage ledger is the authority. A stale
  // marker never gives the player an already-registered chassis a second time.
  if(!saved||!owned(workshop))return;
  try{if(storage?.getItem(key)!==null)storage?.removeItem(key);}catch{}
}
