// 炉ノ窪の町防衛時だけ動く、住人とハンターの抽象行動。
// 戦闘・敵・HP・セーブには触れない。既存の区画グラフ（hearth-town-routes.js）を
// 歩いて避難するだけの独立した契約で、DOM も Three.js もタイマーも使わない。
import {ROOMS} from './hearth-town-routes.js';
import {PROFILES} from './hearth-citizen-roster.js';

export const STATES = Object.freeze(['quiet','alarm','active','repelled','fallback','recovery']);
export const LOAD_CAP = 2;
export const ROOM_SECONDS = 5.5;
// 撃退後、全員が落ち着いてから自動で復帰へ移るまでの猶予。呼び出し側が
// recovery を送らなくても quiet まで戻る（自動復帰）。
export const REPELLED_DWELL = 8;
const ROUTINE_SECONDS = 18;
const ACTION_SECONDS = 4.4;
const ROUTINES = Object.freeze(['work','meal','rest']);
const HUNTER_ROUTINES = Object.freeze(['drill','rest']);

// 表示用の読み分け。住人とハンターを色と記号で区別するだけのデータで、
// 3D 造形や当たり判定には影響しない。
export const ROLES = Object.freeze({
  resident:Object.freeze({role:'resident',label:'住民',mark:'●',tone:'#e8c88a'}),
  hunter:Object.freeze({role:'hunter',label:'ハンター',mark:'▲',tone:'#8fd0d8'})
});

// 上限のある区画。それ以外（渡り廊下・車庫など）は通過用で上限を設けない。
export const LIMITED_ROOMS = Object.freeze(['homes','annex','core','power']);
export const ROOM_CAP = Object.freeze({homes:LOAD_CAP,annex:LOAD_CAP,core:LOAD_CAP,power:LOAD_CAP});
export const roomCap = room => ROOM_CAP[room] ?? null;

// 地上の入口から既存の地下区画へ降りる場所。ROOMS の external 区画には links が
// 無いため、この4か所だけを出入り口として明示する。
export const SURFACE_ENTRY = Object.freeze({garden:'crossing',hall:'crossing',bench:'garage',sea:'lake'});

// 通常時の居場所（既存の区画ロスターと同じ部屋）。
export const HOMES = Object.freeze({
  grower:'garden', mechanic:'garage', clerk:'guild', cook:'homes', carrier:'garage', neighbor:'homes'
});
// 警報時の避難先。各室2人まで。合計6人を3室へ分ける。
export const SHELTERS = Object.freeze({
  grower:'homes', mechanic:'core', clerk:'core', cook:'annex', carrier:'homes', neighbor:'annex'
});
// 突破時の更に奥の避難先。こちらも各室2人まで。
export const DEEP_SHELTERS = Object.freeze({
  grower:'power', mechanic:'core', clerk:'power', cook:'annex', carrier:'core', neighbor:'annex'
});
const HUNTERS = Object.freeze([
  Object.freeze({id:'hunter-a', post:'ramp', home:'garage', name:'北の坂道の番'}),
  Object.freeze({id:'hunter-b', post:'guild', home:'garage', name:'ギルド階段の番'})
]);
// 抽象行為。当たり判定や敵の数は変えない。
const HUNTER_ACTIONS = Object.freeze({
  'hunter-a':Object.freeze(['北の坂道を固める','警鐘の連絡をギルドへ渡す','鉄板を担ぎ直す','退避する住人を数える']),
  'hunter-b':Object.freeze(['ギルド階段を見張る','灯を落として戸を閉める','震える住人に声をかける','水桶を運ぶ'])
});
// 既存の町ウォッチの段階を、この契約の6状態へ対応づけるだけ。流れは変えない。
export const FROM_WATCH = Object.freeze({quiet:'quiet',warning:'alarm',raid:'active',clear:'repelled'});
export function defensePhaseForWatch(phase){return FROM_WATCH[phase]??null;}

const internal = id => !!ROOMS[id] && !ROOMS[id].external;

// 避難先の割り当てを室ごとの群れとして返す。上限判定もテストもこれ1つを見る。
export function crowdPlan(phase){
  const table=phase==='fallback'?DEEP_SHELTERS:(phase==='alarm'||phase==='active'||phase==='repelled')?SHELTERS:null;
  if(!table) return Object.freeze({});
  const plan={};
  for(const [id,room] of Object.entries(table)) (plan[room]??=[]).push(id);
  for(const room of Object.keys(plan)) Object.freeze(plan[room]);
  return Object.freeze(plan);
}

// 既存の links を幅優先で歩く。地上の入口だけは SURFACE_ENTRY を初手に使う。
export function retreatRoute(from,to){
  if(!internal(to)){
    const gate=SURFACE_ENTRY[to];
    if(!gate) return null;
    const path=retreatRoute(from,gate);
    return path?[...path,to]:null;
  }
  if(!internal(from)){
    const entry=SURFACE_ENTRY[from];
    if(!entry) return null;
    const tail=retreatRoute(entry,to);
    return tail?[from,...tail]:null;
  }
  if(from===to) return [from];
  const queue=[[from]],seen=new Set([from]);
  while(queue.length){
    const path=queue.shift(),last=path[path.length-1];
    for(const next of ROOMS[last].links??[]){
      if(next===to) return [...path,next];
      if(seen.has(next)||!internal(next)) continue;
      seen.add(next);queue.push([...path,next]);
    }
  }
  return null;
}

function heading(route){
  if(!route) throw new TypeError('No existing underground route');
  return route;
}

// 移動を始める。現在地は経路の最初の区画。到着は経路が1区画になった時。
function send(actor,route,status){
  actor.route=heading(route);actor.leg=0;actor.at=route[0];actor.target=route[route.length-1];
  if(route.length<2) settle(actor,status);else actor.status=status;
}
function settle(actor,status){actor.route=[];actor.leg=0;actor.target=actor.at;actor.status=status;}
const walking = actor => actor.route.length>=2;

function checkCrowd(table,label){
  const loads={};
  for(const [id,room] of Object.entries(table)){
    if(!ROOMS[room]) throw new TypeError(label+' uses an unknown room: '+room);
    loads[room]=(loads[room]??0)+1;
  }
  for(const [room,n] of Object.entries(loads))
    if(roomCap(room)!==null&&n>roomCap(room)) throw new TypeError(label+' over the room cap: '+room);
  return loads;
}

export function createDefense(seed=1){
  if(!Number.isFinite(seed)) throw new TypeError('Defense seed must be finite');
  const d={seed:seed>>>0,phase:'quiet',clock:0,steps:0,log:[],routineClock:0,returnT:0,actors:[]};
  const add=(id,role,home,target,status,name)=>d.actors.push({id,role,name,home,at:home,status,
    routine:role==='resident'?'work':'drill',routineT:(d.actors.length*3.7)%ROUTINE_SECONDS,
    period:ROUTINE_SECONDS+(d.actors.length%3)*1.7,route:[],leg:0,target:home,action:null,actionT:0});
  for(const [id,home] of Object.entries(HOMES)){
    const shelter=SHELTERS[id],deep=DEEP_SHELTERS[id];
    heading(retreatRoute(home,shelter));heading(retreatRoute(home,deep));
    if(shelter===home) throw new TypeError('Shelter must not be the ordinary room');
    add(id,'resident',home,shelter,'routine',PROFILES[id]?.name??id);
  }
  for(const hunter of HUNTERS){
    heading(retreatRoute(hunter.home,hunter.post));
    add(hunter.id,'hunter',hunter.home,hunter.post,'routine',hunter.name);
    d.actors.find(a=>a.id===hunter.id).post=hunter.post;
  }
  checkCrowd(SHELTERS,'alarm crowd');checkCrowd(DEEP_SHELTERS,'fallback crowd');
  log(d,'phase','quiet');
  return d;
}

function log(d,type,phase,extra={}){
  d.log.push({clock:d.clock,type,phase,...extra});
  if(d.log.length>48) d.log.splice(0,d.log.length-48);
}
function random(d){d.seed=(Math.imul(d.seed,1664525)+0x3C6EF35F)>>>0;return d.seed/4294967296;}

// 通常の生活周期。イベント中は止め、quiet に戻ったら同じ周期を再開する。
function daily(d,a,dt){
  if(a.status!=='routine') return;
  a.routineT+=dt;
  if(a.routineT<a.period) return;
  a.routineT=0;
  const k=a.role==='resident'?ROUTINES.indexOf(a.routine):HUNTER_ROUTINES.indexOf(a.routine);
  a.routine=a.role==='resident'?ROUTINES[(k+1)%ROUTINES.length]:HUNTER_ROUTINES[(k+1)%HUNTER_ROUTINES.length];
  log(d,'routine',d.phase,{id:a.id,routine:a.routine});
}

function advance(d,a,dt){
  if(!walking(a)) return true;
  a.leg+=dt/ROOM_SECONDS;
  while(a.leg>=1-1e-9&&a.route.length>1){a.leg=Math.max(0,a.leg-1);a.route.shift();a.at=a.route[0];}
  if(a.route.length<=1){settle(a,a.status);return true;}
  return false;
}

function arrive(d,a){
  switch(d.phase){
    case 'alarm': case 'active': settle(a,a.role==='resident'?'sheltered':'post');break;
    case 'fallback': settle(a,a.role==='resident'?'sheltered':'held');break;
    case 'repelled': settle(a,a.role==='resident'?'sheltered':(a.at===a.post?'post':'held'));break;
    case 'recovery': settle(a,'routine');a.routineT=0;break;
    default: settle(a,'routine');a.routineT=0;
  }
  log(d,'arrive',d.phase,{id:a.id,at:a.at,status:a.status});
}

function assignCivilians(d,phase){
  for(const a of d.actors){
    if(a.role!=='resident') continue;
    const target=phase==='fallback'?DEEP_SHELTERS[a.id]:SHELTERS[a.id];
    if(a.at===target){settle(a,'sheltered');continue;}
    // 既に同じ避難先へ歩いているなら経路を組み直さない（重複遷移の安定性）。
    if(walking(a)&&a.target===target){a.status=phase==='fallback'?'fallback':'moving';continue;}
    send(a,retreatRoute(a.at,target),phase==='fallback'?'fallback':'moving');
  }
}
function assignHunters(d,phase){
  for(const a of d.actors){
    if(a.role!=='hunter') continue;
    const target=phase==='fallback'?a.home:a.post;
    if(a.at===target){settle(a,phase==='fallback'?'held':'post');continue;}
    if(walking(a)&&a.target===target){a.status=phase==='fallback'?'fallback':'moving';continue;}
    send(a,retreatRoute(a.at,target),'moving');
  }
}

export function setPhase(d,next){
  if(!STATES.includes(next)) throw new TypeError('Unknown defense phase: '+next);
  if(d.phase===next) return d;
  d.phase=next;d.returnT=0;log(d,'phase',next);
  switch(next){
    case 'quiet':
      for(const a of d.actors){a.at=a.home;settle(a,'routine');a.routineT=0;a.action=null;a.actionT=0;
        a.routine=a.role==='resident'?'work':'drill';}
      log(d,'normal',next);break;
    case 'alarm':
      assignCivilians(d,'alarm');assignHunters(d,'alarm');break;
    case 'active':
      assignCivilians(d,'alarm');assignHunters(d,'alarm');
      for(const a of d.actors)if(a.role==='hunter'&&a.at===a.post)settle(a,'post');
      break;
    case 'repelled':
      // 歩いている者は歩き切る。途中の部屋で「持ち場にいる」ことにしない。
      for(const a of d.actors){
        a.action=null;a.actionT=0;
        if(walking(a)){a.status='moving';continue;}
        if(a.role==='resident') settle(a,a.at===SHELTERS[a.id]||a.at===DEEP_SHELTERS[a.id]?'sheltered':'held');
        else settle(a,a.at===a.post?'post':'held');
      }
      break;
    case 'fallback':
      assignCivilians(d,'fallback');assignHunters(d,'fallback');break;
    case 'recovery':
      for(const a of d.actors){
        if(a.at===a.home){settle(a,'routine');a.routineT=0;continue;}
        send(a,retreatRoute(a.at,a.home),'returning');
      }
      break;
  }
  return d;
}

function shelterPressure(d){
  const loads={};
  for(const a of d.actors){
    if(a.role!=='resident'||a.status==='moving'||a.status==='returning') continue;
    loads[a.at]=(loads[a.at]??0)+1;
  }
  return loads;
}

// 撃退後に自動で recovery へ移す。呼び出し側の入力を待たない。
function autoReturn(d,dt){
  if(d.phase!=='repelled') return;
  if(d.actors.some(walking)){d.returnT=0;return;}
  d.returnT+=dt;
  if(d.returnT>=REPELLED_DWELL){d.returnT=0;setPhase(d,'recovery');}
}

export function stepDefense(d,dt){
  if(!Number.isFinite(dt)||dt<0) throw new TypeError('Defense dt must be a non-negative number');
  if(dt===0) return d;
  d.clock+=dt;d.steps++;
  for(const a of d.actors){
    if(!walking(a)){daily(d,a,dt);continue;}
    if(advance(d,a,dt)) arrive(d,a);
  }
  if(d.phase==='active'){
    for(const a of d.actors){
      if(a.role!=='hunter'||a.status!=='post') continue;
      a.actionT-=dt;
      if(a.actionT>0) continue;
      const list=HUNTER_ACTIONS[a.id];
      a.action=list[Math.floor(random(d)*list.length)];
      a.actionT=ACTION_SECONDS+random(d)*1.8;
      log(d,'action',d.phase,{id:a.id,action:a.action,at:a.at});
    }
  }
  autoReturn(d,dt);
  // 撃退の停留を過ぎると自動で recovery。全員が戻り、生活周期へ就いた時だけ
  // quiet へ戻る（自動で通常状態へ復帰）。
  if(d.phase==='recovery'&&d.actors.every(a=>a.status==='routine'&&a.at===a.home)){
    d.phase='quiet';log(d,'phase','quiet');log(d,'normal','quiet');
  }
  return d;
}

function autoReturnView(d){
  if(d.phase==='repelled') return {state:'waiting',remaining:Math.max(0,REPELLED_DWELL-d.returnT)};
  if(d.phase==='recovery') return {state:'returning',remaining:null};
  return {state:'idle',remaining:null};
}

export function defenseView(d){
  const rooms={},inTransit=[];
  for(const a of d.actors){
    if(a.role!=='resident') continue;
    if(a.status==='moving'||a.status==='returning') inTransit.push({id:a.id,from:a.at,to:a.target,status:a.status});
    else rooms[a.at]=(rooms[a.at]??0)+1;
  }
  const overCap=Object.entries(rooms).filter(([room,n])=>roomCap(room)!==null&&n>roomCap(room));
  const civilians=d.actors.filter(a=>a.role==='resident').map(a=>{
    const {id,name,at,status,routine,route,target}=a;
    return {id,name,role:'resident',tag:ROLES.resident.label,mark:ROLES.resident.mark,tone:ROLES.resident.tone,
      at,status,routine,route:[...route],target};
  });
  const hunters=d.actors.filter(a=>a.role==='hunter').map(a=>{
    const {id,name,at,status,action,route,target,post}=a;
    return {id,name,role:'hunter',tag:ROLES.hunter.label,mark:ROLES.hunter.mark,tone:ROLES.hunter.tone,
      at,status,action,route:[...route],target,post};
  });
  const over=overCap.map(([room,n])=>({room,n}));
  const plan=crowdPlan(d.phase);
  const roomDetail=LIMITED_ROOMS.map(room=>{
    const load=rooms[room]??0,cap=roomCap(room);
    return {room,cap,load,ok:load<=cap,ids:civilians.filter(a=>a.at===room).map(a=>a.id),
      intended:(plan[room]??[]).slice()};
  });
  return {phase:d.phase,clock:d.clock,steps:d.steps,cap:LOAD_CAP,rooms,inTransit,
    overCap:over,loadOk:!over.length,roomDetail,autoReturn:autoReturnView(d),
    counts:{civilians:civilians.length,hunters:hunters.length,inTransit:inTransit.length,
      sheltered:civilians.filter(a=>a.status==='sheltered').length,
      routine:civilians.filter(a=>a.status==='routine').length},
    normal:d.phase==='quiet'&&civilians.every(a=>a.status==='routine')&&
      d.actors.every(a=>a.at===a.home),
    civilians,hunters,log:d.log.slice(-12).map(e=>({...e}))};
}
