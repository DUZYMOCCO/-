// 町の補修：北門防衛で傷んだ町の小さな設え（側灯・共用整備灯・手すり管）が
// 無傷 → 損傷 → 修理中 → 復旧 と実シーンで移り変わるための純粋規則。
// DOM・描画・時計・保存に依存しない。修理はプレイヤーの在席を待たない。
// 報酬は一切持たない（防衛の報酬と二重にならない）。
export const REPAIRS_KEY='metal-tank-trial-20261226:town-repairs:v1';
export const REPAIR_PHASES=Object.freeze(['intact','damaged','repairing','restored']);
// 町の中央車道（|x|<=3.2）に置かない。入口の側灯・整備灯・手すりは肩にだけ残す。
export const WALK_CORRIDOR=3.2;
// threshold は門の残量。門がその値を割ったとき、その設えが見える損傷になる。
// seconds は修理にかかる実秒。退却（fallback）は手間が増し、不在は少しだけ伸びる。
export const REPAIR_PROPS=Object.freeze([
  Object.freeze({id:'gate-lamps',label:'北門の側灯',kind:'entrance',x:0,z:-28,
    anchors:Object.freeze([Object.freeze({x:-5.77,z:-28}),Object.freeze({x:5.77,z:-28})]),
    threshold:84,seconds:12,fallbackExtra:4,units:2}),
  Object.freeze({id:'garage-lights',label:'共用整備灯',kind:'garage',x:-7.1,z:-1.3,
    anchors:Object.freeze([Object.freeze({x:-7.09,z:-1.33}),Object.freeze({x:-6.46,z:-4.56})]),
    threshold:58,seconds:16,fallbackExtra:4,units:2}),
  Object.freeze({id:'gate-rail',label:'入口の手すり管',kind:'rail',x:5.1,z:-26,
    anchors:Object.freeze([Object.freeze({x:3.9,z:-26}),Object.freeze({x:6.3,z:-26})]),
    threshold:34,seconds:9,fallbackExtra:3,units:4}),
]);
export const ABSENT_REPAIR_EXTRA=1;
const PROP_BY_ID=Object.freeze(Object.fromEntries(REPAIR_PROPS.map(p=>[p.id,p])));
const finite=n=>Number.isFinite(n);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const round=n=>Math.round(n*100)/100;

export function createTownRepairs({raid=0,cycle=0}={}){
  return {version:1,raid:finite(raid)?raid>>>0:0,cycle:clamp(Math.trunc(finite(cycle)?cycle:0),0,100000),
    props:REPAIR_PROPS.map(p=>({id:p.id,phase:'intact',progress:0,need:0}))};
}
export function beginRepairRaid(repairs,{raid=0,cycle=0}={}){
  if(!repairs)return [];
  // Never rewind a site that is already visibly damaged or being repaired.
  // A restored town is ready for the next raid: its fixtures return to intact.
  const busy=repairs.props.some(p=>p.phase==='damaged'||p.phase==='repairing');
  repairs.raid=finite(raid)?raid>>>0:repairs.raid;
  repairs.cycle=clamp(Math.trunc(finite(cycle)?cycle:repairs.cycle+1),0,100000);
  if(busy)return [];
  for(const p of repairs.props){p.phase='intact';p.progress=0;p.need=0;}
  return ['repair-reset'];
}
function needFor(prop,defense){
  const extra=(defense.resolved==='fallback'?prop.fallbackExtra:0)
    +(defense.presence==='absent'?ABSENT_REPAIR_EXTRA:0);
  return prop.seconds+extra;
}
// 門の残量から損傷を一度だけ付け、結末が出たら損傷を修理中へ移し、修理を進める。
// 同じ状態で何度呼んでもイベントは増えない（冪等）。progress は決して後退しない。
export function stepTownRepairs(repairs,defense,dt=0){
  const events=[];
  if(!repairs||!defense)return events;
  const step=finite(dt)&&dt>0?dt:0;
  const attack=['wave','repelled','fallback','recovery'].includes(defense.phase);
  const gate=finite(defense.gate)?defense.gate:0;
  if(attack){
    for(const p of repairs.props){
      if(p.phase!=='intact')continue;
      const def=PROP_BY_ID[p.id];
      if(gate<=def.threshold){p.phase='damaged';p.progress=0;p.need=0;events.push({type:'repair-damaged',id:p.id});}
    }
  }
  if(defense.resolved==='repelled'||defense.resolved==='fallback'||defense.phase==='recovery'){
    for(const p of repairs.props){
      if(p.phase!=='damaged')continue;
      p.phase='repairing';p.progress=0;
      p.need=needFor(PROP_BY_ID[p.id],{...defense,resolved:defense.resolved??(defense.phase==='fallback'?'fallback':'repelled')});
      events.push({type:'repair-start',id:p.id,need:p.need});
    }
  }
  if(step>0){
    for(const p of repairs.props){
      if(p.phase!=='repairing')continue;
      p.progress=Math.min(p.need,p.progress+step);
      if(p.progress>=p.need){
        p.phase='restored';p.progress=p.need;
        events.push({type:'repair-complete',id:p.id});
      }
    }
  }
  return events;
}
export function repairRecord(repairs){
  return {version:1,raid:repairs?.raid>>>0??0,cycle:repairs?.cycle??0,
    props:(repairs?.props??[]).map(p=>({id:p.id,phase:p.phase,progress:round(Math.max(0,p.progress??0)),
      need:round(Math.max(0,p.need??0))}))};
}
export function writeRepairs(storage,repairs){
  try{if(!storage)return false;storage.setItem(REPAIRS_KEY,JSON.stringify(repairRecord(repairs)));return true;}catch{return false;}
}
export function readRepairs(storage){
  try{
    const r=JSON.parse(storage?.getItem(REPAIRS_KEY)??'null');
    if(r?.version!==1||!Array.isArray(r.props))return null;
    const seen=new Set(),props=[];
    for(const row of r.props){
      if(!row||!PROP_BY_ID[row.id]||seen.has(row.id)||!REPAIR_PHASES.includes(row.phase))continue;
      seen.add(row.id);
      const need=clamp(finite(row.need)?row.need:0,0,1000);
      let progress=clamp(finite(row.progress)?row.progress:0,0,need>0?need:1000);
      let phase=row.phase;
      // A complete but unsaved frame is a restored site; never report repair backwards.
      if(phase==='repairing'&&need>0&&progress>=need){phase='restored';progress=need;}
      props.push({id:row.id,phase,progress,need});
    }
    if(props.length!==REPAIR_PROPS.length)return null;
    return {version:1,raid:finite(r.raid)?r.raid>>>0:0,cycle:clamp(Math.trunc(finite(r.cycle)?r.cycle:0),0,100000),props};
  }catch{return null;}
}
export function restoreRepairs(record){
  if(!record||record.version!==1||!Array.isArray(record.props))return null;
  const repairs=createTownRepairs({raid:record.raid,cycle:record.cycle});
  const byId=Object.fromEntries(record.props.map(p=>[p.id,p]));
  if(Object.keys(byId).length!==REPAIR_PROPS.length)return null;
  for(const p of repairs.props){
    const saved=byId[p.id];
    if(!saved||!REPAIR_PHASES.includes(saved.phase))return null;
    p.phase=saved.phase;
    p.need=clamp(finite(saved.need)?saved.need:0,0,1000);
    p.progress=clamp(finite(saved.progress)?saved.progress:0,0,Math.max(p.need,1000));
    if(p.phase==='repairing'){
      if(!(p.need>0))return null;
      if(p.progress>=p.need){p.phase='restored';p.progress=p.need;}
    }
    if(p.phase==='restored'&&p.need>0)p.progress=p.need;
    if(p.phase==='damaged'||p.phase==='intact'){p.progress=0;p.need=0;}
  }
  return repairs;
}
export function repairView(repairs){
  const props=(repairs?.props??[]).map(p=>{
    const def=PROP_BY_ID[p.id];
    const fraction=p.need>0?clamp(p.progress/p.need,0,1):0;
    return {id:p.id,label:def.label,kind:def.kind,x:def.x,z:def.z,anchors:def.anchors,
      phase:p.phase,progress:p.progress,need:p.need,fraction,
      damaged:p.phase==='damaged',repairing:p.phase==='repairing',restored:p.phase==='restored',intact:p.phase==='intact'};
  });
  const count=phase=>props.filter(p=>p.phase===phase).length;
  return {version:1,raid:repairs?.raid??0,cycle:repairs?.cycle??0,props,
    intact:count('intact'),damaged:count('damaged'),repairing:count('repairing'),restored:count('restored'),
    active:count('damaged')+count('repairing')>0,finished:props.every(p=>p.phase==='intact'||p.phase==='restored'),
    progress:props.reduce((a,p)=>a+p.progress,0)};
}
