import {DIG_RECEIPT} from '../03_field/dig-gallery.js';
import {SALT_CACHE_RECEIPT} from '../03_field/salt-cache.js';
import {SLUICE_RECEIPT} from '../03_field/sluice-alcove.js';
import {DRY_RUIN_RECEIPT} from '../03_field/dry-ruin.js';

const KEY='metal-tank-trial-20261226:salt-cache:v1';
// Keep literal legacy IDs. Mixed deliveries are a single ledger entry, so a retry
// cannot commit one of the rewards without the others or increment returns twice.
const excavationParts=[
  ['digGallery',DIG_RECEIPT],['saltCache',SALT_CACHE_RECEIPT],['sluiceAlcove',SLUICE_RECEIPT],['dryRuinCoil',DRY_RUIN_RECEIPT]
];
const validBatchParts=new Map(Array.from({length:(1<<excavationParts.length)-1},(_,i)=>{
  const members=excavationParts.filter((_,bit)=>(i+1)&(1<<bit));
  return [members.length===1?members[0][1]:'excavation:'+members.map(([name])=>name).join('+')+':v1',
    members.map(([,id])=>id)];
}));
const RAW=JSON.stringify({version:1,collected:true});

export function readSaltCache(storage){
  try{
    const v=JSON.parse(storage?.getItem(KEY)??'null');
    return v?.version===1&&v.collected===true;
  }catch{return false;}
}
export function writeSaltCache(storage){
  try{
    storage?.setItem(KEY,RAW);
    return storage?.getItem(KEY)===RAW;
  }catch{return false;}
}
export function excavationPaid(workshop,id){
  const receipts=workshop?.receipts??[];
  return receipts.some(receipt=>receipt===id||validBatchParts.get(receipt)?.includes(id));
}
export function pendingSaltCache(collected,workshop){
  return !!collected&&!excavationPaid(workshop,SALT_CACHE_RECEIPT);
}
export function excavationBatchId(dig,salt,sluice=false,dryRuin=false){
  const ids=excavationParts.filter((_,i)=>[dig,salt,sluice,dryRuin][i]).map(([,id])=>id);
  for(const [batch,parts] of validBatchParts)
    if(parts.length===ids.length&&parts.every((id,i)=>id===ids[i]))return batch;
  return null;
}
