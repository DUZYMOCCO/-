// 救助者（待避者）の受け入れ記録：地下街の居住拡張区（annex）の段階を、
// 実セーブの救助結果に結びつけるための純粋規則＋狭い保存境界。
// Pure rules plus one narrow persistence boundary. No DOM, renderer, clock,
// timers or randomness: the accepted head-count is recomputed from the saved
// rows alone, so a reload can neither add nor lose a person.
// 乗車中の便と受け入れ済みの行は別。帰着で同じ行IDを一度だけ確定する。
// 保存キーはプロジェクト共通の名前空間（iron-harbor:<system>:v1）に置く。
// 直前のビルドは未名前空間の `***` に書いていたため、読み出しだけはそこから
// 移行できるようにしてある（書き込みは常に ARRIVALS_KEY）。
export const ARRIVALS_KEY='metal-tank-trial-20261226:arrivals:v1';
export const LEGACY_ARRIVALS_KEYS=Object.freeze(['***']);
export const ARRIVAL_VERSION=1;
// 受け入れ区画が満ちる人数。hearth-town-routes.js の annexStage は 1人で段階1、
// 8人で段階2。8 は初期値ではなく上限。
export const MAX_RESCUED=8;
// 一往復で荷台に乗せられる人数。
export const RESCUE_PER_TRIP=2;

const ROW_ID=/^rescue:([a-z][A-Za-z0-9]{0,23}):(\d{1,6})$/;
const SITE=/^[a-z][A-Za-z0-9]{0,23}$/;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const natural=(n,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=0&&n<=max;

export function emptyArrivals(){return {version:ARRIVAL_VERSION,arrivals:{}};}
export function validSite(site){return typeof site==='string'&&SITE.test(site);}

function validRow(id,row){
  if(typeof id!=='string'||!object(row)||row.id!==id||!validSite(row.site))return false;
  if(!natural(row.count,RESCUE_PER_TRIP)||row.count<1)return false;
  if(!natural(row.day,9999))return false;
  const m=ROW_ID.exec(id);
  // 行のIDは site と連番で決まる。手で書き換えた行は受け入れない。
  return !!m&&m[1]===row.site;
}
// 保存された行だけを数える。合計は保存値ではなく行の合計なので、
// 捏造した total や壊れた行が人数に混じらない。上限を超える行は採用しない。
export function normaliseArrivals(raw){
  const empty=emptyArrivals();
  if(!object(raw)||raw.version!==ARRIVAL_VERSION||!object(raw.arrivals))return empty;
  const arrivals={};
  let total=0;
  for(const id of Object.keys(raw.arrivals).sort()){
    const row=raw.arrivals[id];
    if(!validRow(id,row))continue;
    if(total+row.count>MAX_RESCUED)continue;
    arrivals[id]={id,site:row.site,count:row.count,day:row.day};
    total+=row.count;
  }
  const ledger={version:ARRIVAL_VERSION,arrivals},p=raw.pending;
  // Only a valid next group from the real pickup with room left can resume.
  if(object(p)&&p.site==='fieldGarage'&&validRow(p.id,p)&&total+p.count<=MAX_RESCUED){
    let n=0;
    for(const row of Object.values(arrivals))
      if(row.site===p.site)n=Math.max(n,Number(ROW_ID.exec(row.id)[2]));
    if(p.id===`rescue:${p.site}:${n+1}`)ledger.pending={id:p.id,site:p.site,count:p.count,day:p.day};
  }
  return ledger;
}
export function rescuedCount(ledger){
  let total=0;
  for(const row of Object.values(normaliseArrivals(ledger).arrivals))total+=row.count;
  return total;
}
export function spaceLeft(ledger){return MAX_RESCUED-rescuedCount(ledger);}
export function canRescue(ledger){return spaceLeft(ledger)>0;}
export function arrivalsAt(ledger,site){
  const rows=Object.values(normaliseArrivals(ledger).arrivals);
  return rows.filter(row=>row.site===site).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
}
export function nextGroup(ledger,site){
  let n=0;
  for(const id of Object.keys(normaliseArrivals(ledger).arrivals)){
    const m=ROW_ID.exec(id);
    if(m&&m[1]===site)n=Math.max(n,Number(m[2]));
  }
  return n+1;
}
// 一度の帰還ぶんの行を足す。上限を超える人数は切り詰める（8人で満員）。
export function addGroup(ledger,{site,count,day=0}={}){
  const base=normaliseArrivals(ledger);
  if(!validSite(site))return {ledger:base,arrival:null,reason:'site'};
  const room=MAX_RESCUED-rescuedCount(base);
  if(room<=0)return {ledger:base,arrival:null,reason:'full'};
  const asked=natural(count,RESCUE_PER_TRIP)&&count>0?count:RESCUE_PER_TRIP;
  const arrival={id:`rescue:${site}:${nextGroup(base,site)}`,site,
    count:Math.min(asked,room),day:natural(day,9999)?day:0};
  return {ledger:{version:ARRIVAL_VERSION,arrivals:{...base.arrivals,[arrival.id]:arrival}},arrival,reason:null};
}
export function readArrivals(storage){
  const value=key=>{
    try{return normaliseArrivals(JSON.parse(storage?.getItem(key)??'null'));}
    catch{return emptyArrivals();}
  };
  const current=value(ARRIVALS_KEY);
  if(current.pending||Object.keys(current.arrivals).length)return current;
  // 旧キーの行だけは読み出しで移行する（次に保存した時から新キーが正）。
  for(const key of LEGACY_ARRIVALS_KEYS){
    const legacy=value(key);
    if(Object.keys(legacy.arrivals).length)return legacy;
  }
  return current;
}
// 書き込み + 読み戻し。行を黙って落とす書き込みは失敗として扱い、
// 呼び出し側は運搬中の人数をそのまま持ち帰って再試行できる。
export function writeArrivals(storage,ledger){
  const clean=normaliseArrivals(ledger);
  const given=object(ledger?.arrivals)?Object.keys(ledger.arrivals).length:0;
  if(Object.keys(clean.arrivals).length!==given||(ledger?.pending&&!clean.pending))return false;
  const raw=JSON.stringify(clean);
  try{
    storage?.setItem(ARRIVALS_KEY,raw);
    return storage?.getItem(ARRIVALS_KEY)===raw;
  }catch{return false;}
}
// 工房へ戻った時の唯一の記録順：
//   1. 行を足す (in memory)
//   2. 保存して読み戻す
//   3. 成功した時だけ受け入れ人数を返す。失敗なら運搬中の人数は残る。
export function recordArrivals(storage,ledger,{site,count,day=0}={}){
  const base=normaliseArrivals(ledger);
  const added=addGroup(base,{site,count,day});
  if(!added.arrival)
    return {ok:false,reason:added.reason==='full'?'受け入れ区画が満員。':'受け入れ先が不明。',ledger:base,arrival:null,total:rescuedCount(base)};
  if(!writeArrivals(storage,added.ledger))
    return {ok:false,reason:'受け入れを保存できない。',ledger:base,arrival:null,total:rescuedCount(base)};
  return {ok:true,reason:null,ledger:added.ledger,arrival:added.arrival,total:rescuedCount(added.ledger)};
}

// Persist the in-transit ticket now, not a delivery. Carrying and accepted
// are in one record so a reload cannot land between two separate writes.
export function boardRescue(storage,{site,count,day=0}={}){
  const ledger=readArrivals(storage);
  if(ledger.pending)return {ok:true,ticket:ledger.pending};
  if(site!=='fieldGarage'||!natural(count,RESCUE_PER_TRIP)||count<1)return {ok:false};
  const {arrival}=addGroup(ledger,{site,count,day});
  if(!arrival||!writeArrivals(storage,{...ledger,pending:arrival}))return {ok:false};
  return {ok:true,ticket:arrival};
}
export function finishRescue(storage,id,day=0){
  const base=readArrivals(storage),p=base.pending;
  const old=typeof id==='string'&&Object.hasOwn(base.arrivals,id)?base.arrivals[id]:null;
  if(old)return {ok:true,duplicate:true,arrival:old,total:rescuedCount(base)};
  if(!p||p.id!==id)return {ok:false,reason:'乗車記録が一致しません。'};
  const arrival={...p,day:natural(day,9999)?day:p.day};
  const ledger={version:ARRIVAL_VERSION,arrivals:{...base.arrivals,[id]:arrival}};
  if(!writeArrivals(storage,ledger))return {ok:false,reason:'受け入れを保存できません。'};
  return {ok:true,duplicate:false,arrival,total:rescuedCount(ledger)};
}
