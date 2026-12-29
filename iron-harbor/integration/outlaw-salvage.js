// 無法者の遺棄車体の回収。すべて架空のアーケード用ルール。
// Pure rules plus one narrow persistence boundary. No DOM, renderer, wall clock,
// timers or pseudo-random source: whether a disabled hull can be saved is a stable function
// of its wreck id, so a reload can neither reroll the roll nor mint a second claim.
// Nothing is awarded until a claim is committed to the existing workshop ledger
// (02_workshop/workshop.js) at garage return. This module never reads or writes the
// town defence record and has no influence on defence success.
import {MATERIALS,receiveLoot,saveWorkshopStatus} from '../02_workshop/workshop.js';

export const CLAIM_KEY='iron-harbor:outlaw-salvage:v1';
export const LEDGER_VERSION=1;
export const CONDITIONS=Object.freeze(['disabled','totaled']);
export const OUTCOMES=Object.freeze(['recover','parts']);
// Roughly six disabled hulls in ten are worth towing home; the rest strip down.
export const RECOVERY_PERMILLE=600;
export const MAX_PARTS=6;
// The workshop accepts at most 9999 per material for one receipt. The strip
// bonus (<=6) must still fit after the wreck's own cargo is added.
export const MAX_CARGO=9990;
export const RECOVERED_CHASSIS='skiff';

const MATERIAL_KEYS=Object.freeze(Object.keys(MATERIALS));
const WreckId=/^[0-9A-Za-z][0-9A-Za-z:._-]{0,79}$/;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const has=(o,k)=>typeof k==='string'&&Object.prototype.hasOwnProperty.call(o,k);
const natural=(n,max=MAX_CARGO)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const bag=()=>Object.fromEntries(MATERIAL_KEYS.map(k=>[k,0]));
const add=(a,b)=>Object.fromEntries(MATERIAL_KEYS.map(k=>[k,(a[k]??0)+(b[k]??0)]));

export function isWreckId(value){return typeof value==='string'&&WreckId.test(value);}

// 画面に出す車体名。データに既存の表示名（name/label）があればそれを優先し、無ければ日本語の種別名にする。
// 内部ID（wreck.id）は画面に出さない。
export const WRECK_TYPE_NAME='無法者の遺棄車体';
export function wreckLabel(wreck){
  for(const key of ['name','label']){
    const value=wreck?.[key];
    if(typeof value==='string'&&value.trim())return value.trim();
  }
  return WRECK_TYPE_NAME;
}

// A stable, receipt-shaped id. The workshop dedupes on this string, so the same
// wreck can only ever become the same claim, before and after a reload.
export function claimId(wreckId){return isWreckId(wreckId)?'outlaw:'+wreckId:null;}

// FNV-1a over the id, then two avalanche mixes. Deterministic on every engine.
function hash(text){
  let n=2166136261;
  for(let i=0;i<text.length;i++)n=Math.imul(n^text.charCodeAt(i),16777619);
  n=Math.imul(n^(n>>>16),0x7feb352d);
  n=Math.imul(n^(n>>>15),0x846ca68b);
  return (n^(n>>>16))>>>0;
}
export function recoveryRoll(wreckId){
  return isWreckId(wreckId)?hash('outlaw-salvage:'+wreckId)%1000:null;
}
export function canRecover(wreckId){
  const roll=recoveryRoll(wreckId);
  return roll!==null&&roll<RECOVERY_PERMILLE;
}

function cargoOf(raw){
  if(raw==null)return bag();
  if(!object(raw))return null;
  const out=bag();
  for(const key of Object.keys(raw)){
    if(!has(MATERIALS,key)||!natural(raw[key]))return null;
    out[key]=raw[key];
  }
  return out;
}
function partsOf(raw,wreckId){
  if(raw==null)return 1+(recoveryRoll(wreckId)??0)%3;
  return natural(raw,MAX_PARTS)&&raw>0?raw:null;
}
// A saved hull keeps its own loaded cargo and adds one usable plate. A stripped
// hull yields scrap/shell only; "parts" are the workshop's build materials, never
// a fabricated armour piece (the garage validator would reject invented parts).
function rewardMaterials(outcome,parts,cargo){
  const base=bag();
  if(outcome==='recover')base.scrap=1;
  else{base.scrap=parts;if(parts>=3)base.shell=1;}
  return add(base,cargo??bag());
}

// Read-only preview for a field marker. Calling this has no side effect.
export function inspectWreck(wreck){
  if(!object(wreck))return {ok:false,reason:'車体の記録がない。'};
  if(!isWreckId(wreck.id))return {ok:false,reason:'車体IDが不正。'};
  if(!CONDITIONS.includes(wreck.condition))return {ok:false,reason:'車体の状態が不明。'};
  const cargo=cargoOf(wreck.cargo);
  if(!cargo)return {ok:false,reason:'積荷の記録が不正。'};
  const parts=partsOf(wreck.parts,wreck.id);
  if(parts===null)return {ok:false,reason:'部品数の記録が不正。'};
  const recover=wreck.condition==='disabled'&&canRecover(wreck.id);
  const outcome=recover?'recover':'parts';
  return {
    ok:true,id:claimId(wreck.id),wreck:wreck.id,condition:wreck.condition,
    outcome,chassis:recover?RECOVERED_CHASSIS:null,parts,cargo,
    materials:rewardMaterials(outcome,parts,cargo),roll:recoveryRoll(wreck.id)
  };
}

function claimOf(preview){
  return {
    id:preview.id,wreck:preview.wreck,condition:preview.condition,
    outcome:preview.outcome,chassis:preview.chassis,parts:preview.parts,
    cargo:{...preview.cargo}
  };
}
function validClaim(id,claim){
  if(!object(claim)||claim.id!==id||!isWreckId(claim.wreck)||claimId(claim.wreck)!==id)return false;
  if(!CONDITIONS.includes(claim.condition)||!OUTCOMES.includes(claim.outcome))return false;
  const cargo=cargoOf(claim.cargo);
  if(!cargo||!natural(claim.parts,MAX_PARTS)||claim.parts<1)return false;
  const preview=inspectWreck({id:claim.wreck,condition:claim.condition,cargo,parts:claim.parts});
  return preview.ok&&preview.outcome===claim.outcome&&preview.chassis===claim.chassis;
}

export function emptyLedger(){return {version:LEDGER_VERSION,claims:{}};}
// Rebuild from scratch: unknown keys, inherited objects and malformed rows do not
// survive. Valid rows always keep their cargo so a torn read cannot drop a load.
export function normaliseLedger(raw){
  if(!object(raw)||raw.version!==LEDGER_VERSION||!object(raw.claims))return emptyLedger();
  const claims={};
  for(const [id,claim] of Object.entries(raw.claims)){
    if(!validClaim(id,claim))continue;
    claims[id]={...claim,id,cargo:cargoOf(claim.cargo)};
  }
  return {version:LEDGER_VERSION,claims};
}

export function readClaims(storage){
  try{return normaliseLedger(JSON.parse(storage?.getItem(CLAIM_KEY)??'null'));}
  catch{return emptyLedger();}
}
// Write + read-back. Refuse a ledger that would silently discard a claim instead
// of persisting a partial list; the caller still holds the wreck in the field.
export function writeClaims(storage,ledger){
  const clean=normaliseLedger(ledger);
  const given=object(ledger?.claims)?Object.keys(ledger.claims).length:0;
  if(Object.keys(clean.claims).length!==given)return false;
  const raw=JSON.stringify(clean);
  try{
    storage?.setItem(CLAIM_KEY,raw);
    return storage?.getItem(CLAIM_KEY)===raw;
  }catch{return false;}
}

// First claim wins. A second observation of the same wreck, with different cargo,
// never overwrites the recorded load: stable id, stable payload.
export function nextClaims(ledger,wreck){
  const base=normaliseLedger(ledger);
  const preview=inspectWreck(wreck);
  if(!preview.ok||has(base.claims,preview.id))return base;
  return {version:LEDGER_VERSION,claims:{...base.claims,[preview.id]:claimOf(preview)}};
}

// Explicit player action. Nothing is salvaged until this is called, and a failed
// ledger write reports failure so the caller can leave the wreck untouched.
// A paid receipt remains authoritative even after the field ledger is pruned.
function hasReceipt(workshop,id){
  return !!id&&Array.isArray(workshop?.receipts)&&workshop.receipts.includes(id);
}
export function isWreckClaimed(wreckId,workshop,ledger){
  const id=claimId(wreckId);
  return !!id&&(hasReceipt(workshop,id)||has(ledger?.claims??{},id));
}

export function openClaim(storage,wreck,workshop=null){
  const ledger=readClaims(storage);
  const id=claimId(wreck?.id);
  const paid=hasReceipt(workshop,id);
  if(paid)return {ok:true,claim:null,paid:true,ledger,stored:false};
  if(id&&has(ledger.claims,id))return {ok:true,claim:ledger.claims[id],paid:false,ledger,stored:false};
  const next=nextClaims(ledger,wreck);
  if(!id||!has(next.claims,id))return {ok:false,claim:null,paid:false,ledger,stored:false,reason:'車体を確認できない。'};
  const stored=writeClaims(storage,next);
  return stored
    ?{ok:true,claim:next.claims[id],paid:false,ledger:next,stored:true}
    :{ok:false,claim:null,paid:false,ledger,stored:false,reason:'回収票を保存できない。'};
}

export function pruneDelivered(ledger,workshop){
  const base=normaliseLedger(ledger);
  const receipts=new Set(Array.isArray(workshop?.receipts)?workshop.receipts:[]);
  const paid=Object.keys(base.claims).filter(id=>receipts.has(id));
  if(!paid.length)return base;
  const claims={...base.claims};
  for(const id of paid)delete claims[id];
  return {version:LEDGER_VERSION,claims};
}
export function pendingClaims(ledger,workshop){
  const base=normaliseLedger(ledger);
  const receipts=new Set(Array.isArray(workshop?.receipts)?workshop.receipts:[]);
  return Object.keys(base.claims).sort().map(id=>base.claims[id]).filter(claim=>!receipts.has(claim.id));
}
export function claimStatus(claim,workshop){
  if(!object(claim)||typeof claim.id!=='string')return null;
  return (Array.isArray(workshop?.receipts)&&workshop.receipts.includes(claim.id))?'paid':'pending';
}
// Exactly the packet the existing garage accepts (see receiveLoot).
export function claimPacket(claim){
  if(!object(claim)||typeof claim.id!=='string'||!validClaim(claim.id,claim))return null;
  return {id:claim.id,materials:rewardMaterials(claim.outcome,claim.parts,claim.cargo),
    chassis:claim.chassis===RECOVERED_CHASSIS?RECOVERED_CHASSIS:null};
}
// Preview for a panel: amount that will reach the garage, not a second inventory.
export function claimReward(claim){
  const packet=claimPacket(claim);
  return packet?{claimId:packet.id,materials:{...packet.materials},chassis:packet.chassis}:null;
}

// 帰還時の唯一のコミット順:
//   1. 未払いの票だけ receiveLoot で次の作業場状態を組み立てる (in memory)
//   2. その状態を 1 回の saveWorkshopStatus で書く (read-back 済み)
//   3. 成功した時だけ台帳から票を消す
// 2 で失敗 -> 台帳はそのまま、積荷もそのまま。再試行できる。
// 3 で失敗 / 途中で落ちる -> 作業場の receipt が正なので、再読込後は
// pendingClaims が空になり二重受給しない。次回の settle が古い票を掃除する。
export function settleClaims(workshop,ledger,storage){
  if(!object(workshop)||!Array.isArray(workshop.receipts))
    return {ok:false,reason:'作業場の記録がない。',workshop,ledger,delivered:[],ledgerSaved:false};
  const clean=pruneDelivered(ledger,workshop);
  const pending=pendingClaims(clean,workshop);
  if(!pending.length){
    const stale=Object.keys(normaliseLedger(ledger).claims).length!==Object.keys(clean.claims).length;
    const ledgerSaved=!stale||writeClaims(storage,clean);
    return {ok:true,workshop,ledger:ledgerSaved?clean:normaliseLedger(ledger),
      delivered:[],ledgerSaved};
  }
  let next=workshop;
  const delivered=[];
  for(const claim of pending){
    const packet=claimPacket(claim);
    if(!packet)continue;
    const after=receiveLoot(next,packet);
    if(after!==next&&after.receipts.includes(claim.id)){next=after;delivered.push(claim.id);}
  }
  if(!delivered.length)
    return {ok:false,reason:'回収票を受け取れない。',workshop,ledger:clean,delivered:[],ledgerSaved:false};
  if(!saveWorkshopStatus(storage,next).ok)
    return {ok:false,reason:'作業場の記録を保存できない。',workshop,ledger:clean,delivered:[],ledgerSaved:false};
  const remaining=pruneDelivered(clean,next);
  const ledgerSaved=writeClaims(storage,remaining);
  return {ok:true,workshop:next,ledger:ledgerSaved?remaining:clean,
    delivered,ledgerSaved,duplicateBlocked:true};
}
export function returnClaims(storage,workshop){
  return settleClaims(workshop,readClaims(storage),storage);
}
