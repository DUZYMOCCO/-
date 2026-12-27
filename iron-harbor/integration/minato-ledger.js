// 非公開試作「ミナト回収 → 本編の正規台帳」の最小入口。
// ここが持つのは、検証ずみの受領票を本編側の専用台帳へ1件だけ受け取ることと、
// プレイヤーが本編の工房で明示確認した時だけ公式の receiveLoot へ渡す計画を作ること。
// 装甲の製作・装着は 02_workshop/workshop.js の forge / equip（本編の工房UI）に任せる。
// 試遊の storage を読む・移す・コピーする処理は持たない。iframe/通信/DOM/時計も使わない。
// この台帳は本編が所有し、検証を通った固定形の受領票だけを保存する。
import {MATERIALS,receiveLoot,saveWorkshopStatus,validWorkshop} from '../02_workshop/workshop.js';

export const MINATO_INTAKE_KEY='iron-harbor:minato-intake:v1';
export const MINATO_INTAKE_VERSION=1;
export const MINATO_EVIDENCE_KIND='minato-handover';
export const MINATO_EVIDENCE_VERSION=1;
export const MINATO_RECEIPT_PREFIX='minato:';
// 試作の受領票1枚は ARMOR_PART.cost.shell（鉄殻1個）と同じ。2個以上の水増しは拒む。
export const MINATO_SHELL_GRANT=1;
const MAX_COLLECTION_ID=80;
const CollectionId=/^[0-9A-Za-z][0-9A-Za-z:._-]{0,79}$/;
const EVIDENCE_KEYS=Object.freeze(['kind','version','collectionId','handover','shell']);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const has=(o,k)=>typeof k==='string'&&Object.prototype.hasOwnProperty.call(o,k);
const frozen=value=>Object.freeze({...value});

export function isMinatoCollectionId(value){
  return typeof value==='string'&&value.length<=MAX_COLLECTION_ID&&CollectionId.test(value);
}
export function minatoReceiptId(collectionId){
  return isMinatoCollectionId(collectionId)?MINATO_RECEIPT_PREFIX+collectionId:null;
}

// 試遊モデル（docs/.../minato-armor-model.js）の公開スナップショットだけを読む。
// 条件は「実際の回収IDがあり、シオへの受渡しが成功し、受領票が未消費で、
// 試遊側ではまだ装甲を確定していない」こと。試遊の確定装甲は本編へ持ち込まない。
export function minatoEvidenceFromTrialSnapshot(snapshot){
  if(!object(snapshot))return {ok:false,reason:'no-snapshot'};
  if(snapshot.armorCount!==0||(Array.isArray(snapshot.armors)&&snapshot.armors.length))
    return {ok:false,reason:'armor-already-confirmed'};
  if(snapshot.diagram?.confirmed===true||Number(snapshot.receipt?.consumed)>0)
    return {ok:false,reason:'armor-already-confirmed'};
  const id=snapshot.handover?.collectionId;
  if(snapshot.handover?.success!==true||!isMinatoCollectionId(id))
    return {ok:false,reason:'handover-missing'};
  if(!Array.isArray(snapshot.pickup?.ids)||!snapshot.pickup.ids.includes(id)||
     !Array.isArray(snapshot.handover?.ids)||!snapshot.handover.ids.includes(id))
    return {ok:false,reason:'handover-missing'};
  if(!(Number(snapshot.pickup?.count)>=1)||!(Number(snapshot.handover?.count)>=1))
    return {ok:false,reason:'handover-missing'};
  if(snapshot.receipt?.collectionId!==id||snapshot.receipt?.outstanding!==1||
     snapshot.receipt?.consumed!==0||snapshot.receipt?.granted!==1)
    return {ok:false,reason:'receipt-not-outstanding'};
  return {ok:true,evidence:frozen({
    kind:MINATO_EVIDENCE_KIND,version:MINATO_EVIDENCE_VERSION,
    collectionId:id,handover:true,shell:MINATO_SHELL_GRANT,
  })};
}

// Untrusted payload boundary: exact keys, exact version, exact fixed shell grant.
export function normaliseMinatoEvidence(raw){
  if(!object(raw))return null;
  const keys=Object.keys(raw);
  if(keys.length!==EVIDENCE_KEYS.length||!EVIDENCE_KEYS.every(k=>has(raw,k)))return null;
  if(raw.kind!==MINATO_EVIDENCE_KIND||raw.version!==MINATO_EVIDENCE_VERSION||
     raw.handover!==true||raw.shell!==MINATO_SHELL_GRANT)return null;
  if(!isMinatoCollectionId(raw.collectionId))return null;
  return frozen({
    kind:MINATO_EVIDENCE_KIND,version:MINATO_EVIDENCE_VERSION,
    collectionId:raw.collectionId,handover:true,shell:MINATO_SHELL_GRANT,
  });
}
export function validMinatoEvidence(raw){
  return normaliseMinatoEvidence(raw)!==null;
}

export function emptyMinatoIntake(){return {version:MINATO_INTAKE_VERSION,claims:{}};}
// Rebuild from scratch so unknown keys / inherited objects never survive.
export function normaliseMinatoIntake(raw){
  if(!object(raw)||raw.version!==MINATO_INTAKE_VERSION||!object(raw.claims))return emptyMinatoIntake();
  const claims={};
  for(const [id,row] of Object.entries(raw.claims)){
    if(!object(row)||row.id!==id||!isMinatoCollectionId(row.collectionId))continue;
    if(minatoReceiptId(row.collectionId)!==id||row.shell!==MINATO_SHELL_GRANT)continue;
    claims[id]={id,collectionId:row.collectionId,shell:MINATO_SHELL_GRANT};
  }
  return {version:MINATO_INTAKE_VERSION,claims};
}
export function readMinatoIntake(storage){
  try{return normaliseMinatoIntake(JSON.parse(storage?.getItem(MINATO_INTAKE_KEY)??'null'));}
  catch{return emptyMinatoIntake();}
}
// Write + read-back. Refuse a ledger that would silently drop a row.
export function writeMinatoIntake(storage,ledger){
  const clean=normaliseMinatoIntake(ledger);
  const given=object(ledger?.claims)?Object.keys(ledger.claims).length:0;
  if(Object.keys(clean.claims).length!==given)return false;
  const raw=JSON.stringify(clean);
  try{
    storage?.setItem(MINATO_INTAKE_KEY,raw);
    return storage?.getItem(MINATO_INTAKE_KEY)===raw;
  }catch{return false;}
}
export function pruneMinatoClaim(ledger,receiptId){
  const base=normaliseMinatoIntake(ledger);
  if(typeof receiptId!=='string'||!has(base.claims,receiptId))return base;
  const claims={...base.claims};delete claims[receiptId];
  return {version:MINATO_INTAKE_VERSION,claims};
}
export function minatoPendingClaims(ledger,workshop){
  const base=normaliseMinatoIntake(ledger);
  const receipts=new Set(Array.isArray(workshop?.receipts)?workshop.receipts:[]);
  const seen=new Set();
  return Object.keys(base.claims).sort().map(id=>({...base.claims[id]})).filter(claim=>{
    if(seen.has(claim.collectionId))return false;
    seen.add(claim.collectionId);
    return !receipts.has(claim.id)&&!receipts.has(claim.collectionId);
  });
}

// 本編側の受信入口。ここでは本編のセーブ（workshop:v2）を一切書き換えない。
// 追加するのは本編所有の専用台帳1キーだけ。同じ受領票は最初の1件を保ち、再送で増やさない。
export function acceptMinatoEvidence(storage,workshop,rawEvidence,{check=null}={}){
  if(!storage)return {ok:false,reason:'storage-unavailable',accepted:false,paid:false,duplicate:false};
  if(typeof check==='function'&&!check())
    return {ok:false,reason:'storage-conflict',accepted:false,paid:false,duplicate:false};
  const evidence=normaliseMinatoEvidence(rawEvidence);
  if(!evidence)return {ok:false,reason:'invalid-evidence',accepted:false,paid:false,duplicate:false};
  if(!workshop||!Array.isArray(workshop.receipts))
    return {ok:false,reason:'workshop-unavailable',accepted:false,paid:false,duplicate:false};
  const id=minatoReceiptId(evidence.collectionId);
  const ledger=readMinatoIntake(storage);
  if(workshop.receipts.includes(id)){
    const remaining=pruneMinatoClaim(ledger,id);
    const ledgerSaved=!has(ledger.claims,id)||writeMinatoIntake(storage,remaining);
    return {ok:true,accepted:false,paid:true,duplicate:true,claim:null,receiptId:id,
      ledger:ledgerSaved?remaining:ledger,ledgerSaved};
  }
  if(has(ledger.claims,id)){
    return {ok:true,accepted:false,paid:false,duplicate:true,claim:{...ledger.claims[id]},receiptId:id,
      ledger,ledgerSaved:true};
  }
  const claim={id,collectionId:evidence.collectionId,shell:MINATO_SHELL_GRANT};
  const next={version:MINATO_INTAKE_VERSION,claims:{...ledger.claims,[id]:claim}};
  if(!writeMinatoIntake(storage,next))
    return {ok:false,reason:'intake-save-failed',accepted:false,paid:false,duplicate:false,ledger};
  return {ok:true,accepted:true,paid:false,duplicate:false,claim:{...claim},receiptId:id,
    ledger:next,ledgerSaved:true};
}

// プレイヤーが本編の工房で確定した時だけ呼ぶ、副作用のない計画。
// confirmed:true が無ければ何も変えない。公式の receiveLoot で鉄殻1個だけを納品し、
// 装甲の製作・装着（forge/equip）は本編の工房に残す。連打・再確認は重複を増やさない。
export function planMinatoConfirm(workshop,ledger,{collectionId,confirmed=false}={}){
  const base=normaliseMinatoIntake(ledger);
  if(confirmed!==true)
    return {ok:false,reason:'confirmation-required',workshop,ledger:base,duplicate:false};
  const id=minatoReceiptId(collectionId);
  if(!id)return {ok:false,reason:'invalid-collection-id',workshop,ledger:base,duplicate:false};
  if(!workshop||!validWorkshop(workshop))
    return {ok:false,reason:'invalid-workshop',workshop,ledger:base,duplicate:false};
  if(workshop.receipts.includes(id)){
    return {ok:true,duplicate:true,alreadyPaid:true,workshop,claim:null,packet:null,
      receiptId:id,ledger:pruneMinatoClaim(base,id)};
  }
  const claim=base.claims[id];
  if(!claim)return {ok:false,reason:'no-pending-claim',workshop,ledger:base,duplicate:false,receiptId:id};
  const packet={id,materials:{shell:claim.shell},chassis:null};
  const next=receiveLoot(workshop,packet);
  if(next===workshop||!next.receipts.includes(id)||!validWorkshop(next))
    return {ok:false,reason:'workshop-refused',workshop,ledger:base,duplicate:false,receiptId:id};
  return {ok:true,duplicate:false,alreadyPaid:false,workshop:next,claim:{...claim},
    packet:{id,materials:{...packet.materials},chassis:null},receiptId:id,
    ledger:pruneMinatoClaim(base,id)};
}

// Direct-call helper for Node tests and the small integration entry. The game
// entry (integration/adventure.js) prefers its guarded saveProfile callback and
// only calls this when it has no guard; see connectMinatoLedger below.
export function connectMinatoLedger({storage,getWorkshop,setWorkshop,save=null,check=null}={}){
  return {
    offer(evidence){
      return acceptMinatoEvidence(storage,getWorkshop(),evidence,{check});
    },
    pending(){
      return minatoPendingClaims(readMinatoIntake(storage),getWorkshop());
    },
    // Calling confirm() is the explicit player action; there is no automatic
    // confirm path, and close/reload never calls it.
    confirm(collectionId){
      if(!storage)return {ok:false,reason:'storage-unavailable',duplicate:false};
      if(typeof check==='function'&&!check())return {ok:false,reason:'storage-conflict',duplicate:false};
      const planned=planMinatoConfirm(getWorkshop(),readMinatoIntake(storage),{collectionId,confirmed:true});
      if(!planned.ok)return planned;
      if(planned.duplicate){
        writeMinatoIntake(storage,planned.ledger);
        return planned;
      }
      const saved=typeof save==='function'?save(planned.workshop):saveWorkshopStatus(storage,planned.workshop).ok;
      if(!saved)return {ok:false,reason:'save-failed',workshop:getWorkshop(),duplicate:false};
      setWorkshop(planned.workshop);
      writeMinatoIntake(storage,planned.ledger);
      return {...planned,saved:true};
    },
  };
}
