// 北門防衛イベント：静穏 → 警報 → 鉄の群れの波 → 撃退／退却 → 手当て → 静穏。
// Pure rules only: no DOM, renderer, wall clock or storage globals. Made-up scrap
// monsters reuse the fantasy creature kinds; the town gate, not the vehicle, is the
// thing that can be lost. A completed raid advances one anonymous ordinal; waves,
// reloads and retries never advance it twice, and one ordinal pays at most once.
import {CATALOG} from './catalog.js';
import {CREATURE_BUDGET,SIMULTANEOUS_BUDGET,raidPlan,planAt} from './raid-progression.js';

export const DEFENSE_KEY='metal-tank-trial-20261226:town-defense:v1';
export const DEV_SEED_KEY='metal-tank-trial-20261226:dev-raid:v1';
export const DEFENSE_REWARD=Object.freeze({scrap:2,shell:1});
export const DEFENSE_PHASES=Object.freeze(['quiet','alarm','wave','repelled','fallback','recovery']);
export const ALARM_SECONDS=5;
export const AFTERMATH_SECONDS=5;
export const RECOVERY_SECONDS=Object.freeze({repelled:7,fallback:10});
// A raid that ends while the player is away leaves the town to repair alone.
export const ABSENT_RECOVERY_EXTRA=3;
export const ALLY_INTERVAL=Object.freeze({
  present:Object.freeze({min:2.5,max:3.5}),
  absent:Object.freeze({min:4.6,max:6.2}),
});
export const ARRIVAL_GRACE=20;
export const QUIET_WAIT=Object.freeze({min:210,max:360});
// Kept for older callers and tests: the shape of the first small raid.
export const WAVES=planAt(1,{seed:20261219}).waves;
const GATE_LINE=-17.4, SPAWN_Z=-26;
const rng=s=>{s.seed=(Math.imul(1664525,s.seed)+1013904223)>>>0;return s.seed/4294967296;};
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const finite=n=>Number.isFinite(n);
const whole=(n,lo,hi)=>clamp(Math.trunc(finite(n)?n:lo),lo,hi);

function quietWait(w,forced){
  if(forced)return 1.6;
  const r=rng(w);
  return QUIET_WAIT.min+(QUIET_WAIT.max-QUIET_WAIT.min)*r;
}
function cooldown(w,forced){
  if(forced)return 2.5;
  const r=rng(w);
  return QUIET_WAIT.min+(QUIET_WAIT.max-QUIET_WAIT.min)*r*.85;
}
// The next raid's plan follows the completed ordinal. Recompute only when the
// ordinal or a story flag changes, so quiet frames stay allocation-light.
function quietPlan(d){
  const starter=d.starter===true&&d.forced!==true;
  if(!d.plan||d.plan.raid!==d.raids+1||d.plan.starterFlag!==starter||d.plan.storyEligible!==d.storyEligible){
    d.plan=raidPlan({completed:d.raids,seed:d.seed,starter,storyEligible:d.storyEligible,forced:d.forced});
    d.raid=d.plan.raid;d.waves=d.plan.waves;d.cue=d.plan.cue;
  }
}
export function createDefense({seed=20261219,forced=false,gateHp=100,wait=null,grace=ARRIVAL_GRACE,
    completed=0,starter=false,storyEligible=false}={}){
  if(!finite(seed))throw new TypeError('seed must be finite');
  const counter={seed:seed>>>0};
  const d={seed:counter.seed,forced,phase:'quiet',wave:0,gate:gateHp,gateMax:gateHp,
    wait:finite(wait)?wait:quietWait(counter,forced),grace:finite(grace)?grace:(forced?1.2:ARRIVAL_GRACE),
    alarm:0,next:0,age:0,seq:0,raiders:[],playerHits:0,allyHits:0,
    resolved:null,announced:false,rewarded:false,interrupted:false,suspend:false,
    presence:null,attended:false,recoverySeconds:0,
    raids:whole(completed,0,9999),raid:1,paidRaid:0,
    starter:starter===true,storyEligible:storyEligible===true,plan:null,waves:[],cue:null,
    raidCleared:false,blockedNotice:false,
    restoredNote:'',_counter:counter};
  quietPlan(d);
  return d;
}
// The game supplies story context every so often. During a raid it only updates
// the flags; the current waves were fixed when the alarm started.
export function setRaidContext(d,{starter=false,storyEligible=false}={}){
  if(!d)return d;
  d.starter=starter===true;d.storyEligible=storyEligible===true;
  if(d.phase==='quiet')quietPlan(d);
  return d;
}
export function defenseRecord(d){
  return {version:1,seed:d.seed,phase:d.phase,wave:d.wave,gate:Math.max(0,d.gate),wait:Math.max(0,d.wait??0),
    resolved:d.resolved??null,rewarded:d.rewarded===true,
    presence:d.presence==='present'||d.presence==='absent'?d.presence:null,
    attended:d.attended===true,playerHits:Math.max(0,Math.trunc(d.playerHits??0)),
    raids:whole(d.raids,0,9999),raid:whole(d.raid??(whole(d.raids,0,9999)+1),1,10000),
    paidRaid:whole(d.paidRaid,0,9999),starter:d.starter===true,story:d.storyEligible===true};
}
export function writeDefense(storage,d){
  try{if(!storage)return false;storage.setItem(DEFENSE_KEY,JSON.stringify(defenseRecord(d)));return true;}catch{return false;}
}
export function readDefense(storage){
  try{
    const r=JSON.parse(storage?.getItem(DEFENSE_KEY)??'null');
    if(r?.version!==1||!finite(r.seed)||!DEFENSE_PHASES.includes(r.phase))return null;
    // Anonymous v1 migration: records written before raid progression carry no
    // ordinal fields. A legacy rewarded victory becomes completed raid 1 so it can
    // never advance again or pay twice; everything else starts from the next raid.
    const legacyWin=r.resolved==='repelled'&&r.rewarded===true;
    const raids=whole(finite(r.raids)?r.raids:(legacyWin?1:0),0,9999);
    const paidRaid=whole(finite(r.paidRaid)?r.paidRaid:(legacyWin?raids:0),0,9999);
    const ended=r.phase==='repelled'||r.phase==='fallback'||r.phase==='recovery';
    const raid=whole(finite(r.raid)?r.raid:(ended?(raids||1):raids+1),1,10000);
    return {version:1,seed:r.seed>>>0,phase:r.phase,wave:clamp(Math.trunc(finite(r.wave)?r.wave:0),0,WAVES.length-1),
      gate:clamp(finite(r.gate)?r.gate:0,0,10000),wait:clamp(finite(r.wait)?r.wait:0,0,10000),
      resolved:r.resolved==='repelled'||r.resolved==='fallback'?r.resolved:null,rewarded:r.rewarded===true,
      presence:r.presence==='present'||r.presence==='absent'?r.presence:null,
      attended:r.attended===true,playerHits:clamp(Math.trunc(finite(r.playerHits)?r.playerHits:0),0,10000),
      raids,raid,paidRaid,starter:r.starter===true,story:r.story===true};
  }catch{return null;}
}
export function recoverySeconds(d){
  if(!d||!d.resolved)return 0;
  return (RECOVERY_SECONDS[d.resolved]??RECOVERY_SECONDS.fallback)+(d.presence==='absent'?ABSENT_RECOVERY_EXTRA:0);
}
// Restoring an unfinished raid is a lost defence: no reward, no repeated end line.
export function restoreDefense(record,{grace=ARRIVAL_GRACE}={}){
  if(!record)return null;
  const d=createDefense({seed:record.seed,wait:record.wait,grace,
    completed:whole(record.raids,0,9999),starter:record.starter===true,storyEligible:record.story===true});
  d.raids=whole(record.raids,0,9999);
  d.raid=whole(finite(record.raid)?record.raid:(record.raids??0)+1,1,10000);
  d.paidRaid=whole(record.paidRaid,0,9999);
  // The composition of the raid being restored never depends on whether its
  // start was blocked; the ordinal alone selects it.
  d.plan=planAt(d.raid,{seed:d.seed,starter:false,storyEligible:d.storyEligible});
  d.waves=d.plan.waves;d.cue=d.plan.cue;
  d.wave=whole(record.wave,0,Math.max(0,d.waves.length-1));
  d.gate=record.gate;d.playerHits=record.playerHits??0;
  if(record.phase==='quiet'){
    d.wait=record.wait;d.raidCleared=false;
    quietPlan(d);
  }else if(record.phase==='repelled'||record.phase==='fallback'||record.phase==='recovery'){
    d.resolved=record.resolved??(record.phase==='fallback'?'fallback':'repelled');
    d.phase=record.phase==='recovery'?'recovery':record.phase;
    d.announced=true;d.rewarded=record.rewarded===true;
    d.presence=record.presence??null;d.attended=record.attended===true;
    d.recoverySeconds=recoverySeconds(d);
    d.wait=record.phase==='recovery'?Math.max(1,record.wait):0;
    d.raidCleared=d.resolved==='repelled';
  }else{
    d.phase='recovery';d.resolved='fallback';d.interrupted=true;d.announced=true;
    d.presence='absent';d.attended=false;d.recoverySeconds=recoverySeconds(d);
    d.wait=d.recoverySeconds;d.raidCleared=false;
    d.restoredNote='北門防衛の記録が途切れた。町は退いて体勢を立て直した。';
  }
  return d;
}
export function claimDefenseReward(d,storage,persistAward=null){
  if(!d||d.forced||d.resolved!=='repelled'||d.rewarded||d.presence==='absent'||(d.phase!=='repelled'&&d.phase!=='recovery'))return null;
  // A recorded victory means this distinct raid finished even if the record was
  // written before the ordinal fields existed. Settle the ordinal, then pay once.
  if(d.raids<d.raid)d.raids=Math.max(whole(d.raids,0,9999),whole(d.raid,1,10000));
  if(d.raids<=d.paidRaid)return null;
  const reward={materials:{...DEFENSE_REWARD},raid:d.raids};
  const rec=defenseRecord(d);rec.rewarded=true;rec.paidRaid=d.raids;
  try{
    if(!storage)return null;
    // The live game must durably credit the materials before acknowledging them.
    // Its workshop record deduplicates this ordinal if confirmation is interrupted.
    if(persistAward&&persistAward(reward)!==true)return null;
    storage.setItem(DEFENSE_KEY,JSON.stringify(rec));
  }catch{return null;}
  d.rewarded=true;d.paidRaid=d.raids;
  return reward;
}
export function devDefenseSeed(search,storage){
  try{
    const q=new URLSearchParams(search);
    if(q.get('dev-raid')==='1'){
      const raw=q.get('dev-raid-seed');
      const n=raw===null?NaN:Number(raw);
      return finite(n)&&n>=0?n>>>0:20261219;
    }
  }catch{}
  try{const v=storage?.getItem(DEV_SEED_KEY);if(v==='1'||v==='on')return 20261219;}catch{}
  return null;
}
export function defenseHud(d){
  if(!d)return null;
  const plan=d.plan??raidPlan({completed:whole(d.raids,0,9999),seed:d.seed,
    starter:d.starter===true&&d.forced!==true,storyEligible:d.storyEligible===true,forced:d.forced});
  const waves=Math.max(1,d.waves?.length||plan.waves.length||1);
  return {phase:d.phase,raid:whole(d.raid??(whole(d.raids,0,9999)+1),1,10000),raids:whole(d.raids,0,9999),
    blocked:!!plan.blocked,blockedReason:plan.reason??null,tier:plan.tier,cue:plan.cue,
    wave:Math.min(d.wave+1,waves),waves,gate:Math.max(0,Math.round(d.gate)),gateMax:d.gateMax,
    alive:d.raiders.filter(r=>r.alive).length,resolved:d.resolved,forced:!!d.forced,presence:d.presence,
    attended:!!d.attended,remaining:Math.max(0,Math.ceil(d.wait)),recoverySeconds:recoverySeconds(d)};
}
function outcomeNote(d,resolved,present){
  if(d.interrupted)return d.restoredNote;
  if(resolved==='repelled')return present
    ?'防衛席で鉄の群れを追い払った。町の住人が門を補修している。'
    :'戻ると、町が独力で鉄の群れを追い払っていた。';
  return present
    ?'門を破られた。町は退き、手当てと補修に入った。'
    :'町を離れている間に北門を破られた。戻ると町が門を立て直していた。';
}
// One structured outcome for the HUD: the same data drives the preview and the game.
export function defenseOutcome(d){
  if(!d||!['repelled','fallback','recovery'].includes(d.phase))return null;
  const resolved=d.resolved??(d.phase==='fallback'?'fallback':'repelled');
  const present=d.presence!=='absent';
  const waves=Math.max(1,d.waves?.length??WAVES.length);
  const raids=whole(d.raids,0,9999);
  return {resolved,presence:d.presence??'unknown',present,interrupted:!!d.interrupted,phase:d.phase,
    raid:whole(d.raid??(raids+1),1,10000),raids,ordinal:raids,
    tier:d.plan?.tier??null,cue:d.cue??null,
    wavesCleared:resolved==='repelled'?waves:Math.min(d.wave+1,waves),waves,
    gate:Math.max(0,Math.round(d.gate)),gateMax:d.gateMax,
    reward:resolved==='repelled'&&present?{...DEFENSE_REWARD}:null,claimed:d.rewarded===true,
    paid:raids>0&&whole(d.paidRaid,0,9999)>=raids,
    seconds:recoverySeconds(d),remaining:Math.max(0,Math.ceil(d.wait)),
    title:resolved==='repelled'?'北門 撃退':'北門 退却',
    note:outcomeNote(d,resolved,present)};
}

function beginAlarm(d,api){
  quietPlan(d);
  if(d.plan.blocked)return false;
  d.phase='alarm';d.alarm=ALARM_SECONDS;d.raiders=[];d.playerHits=0;d.allyHits=0;d.wave=0;
  d.resolved=null;d.announced=false;d.rewarded=false;d.interrupted=false;d.age=0;
  d.raidCleared=false;d.presence='present';d.attended=true;d.recoverySeconds=0;d.restoredNote='';
  api.emit('defense-alarm',{wave:1,waves:d.waves.length,raid:d.raid,tier:d.plan.tier,cue:d.cue});
  return true;
}
function spawnWave(d,api){
  d.phase='wave';d.age=0;d.next=2.5+rng(d._counter)*.9;d.raiders=[];
  const members=d.waves[d.wave]??[];
  let used=0;
  members.forEach((member,i)=>{
    const kind=member.kind,size=CATALOG[kind]?.size??'small',cost=CREATURE_BUDGET[size]??1;
    // Budget the bodies one wave can hold at once, even if a plan is edited later.
    if(used+cost>SIMULTANEOUS_BUDGET)return;
    used+=cost;
    const x=1.2+(i%5-2)*2.5,z=SPAWN_Z-(i>>2)*1.4;
    const id=api.spawn({id:'defense:'+d.seed+':'+d.wave+':'+(d.seq++),kind,x,z,heading:Math.PI,hp:CATALOG[kind].hp});
    d.raiders.push({id,kind,alive:true,x0:x,z,z0:z,slot:i,age:0,hit:false});
  });
  api.emit('defense-wave',{wave:d.wave+1,waves:d.waves.length,count:d.raiders.length,raid:d.raid,
    tier:d.plan?.tier??null,cue:d.cue,budget:used});
}
function endRaid(d,how,api,present){
  d.phase=how;d.resolved=how;d.announced=true;
  d.presence=present?'present':'absent';d.attended=d.attended||present;
  d.recoverySeconds=recoverySeconds(d);
  for(const r of d.raiders)r.alive=false;
  api.remove();
  const waves=Math.max(1,d.waves?.length??WAVES.length);
  if(how==='repelled'){
    // One finished raid advances the ordinal exactly once, whether the player or
    // the town landed the last hit. An absent win never pays, but it is finished.
    if(!d.raidCleared){d.raidCleared=true;d.raids=Math.max(whole(d.raids,0,9999),whole(d.raid,1,10000));}
    api.emit('defense-repelled',{wave:waves,gate:Math.max(0,Math.round(d.gate)),presence:d.presence,
      seconds:d.recoverySeconds,raid:d.raid,raids:d.raids,ordinal:d.raids,tier:d.plan?.tier??null,cue:d.cue});
  }else{
    api.emit('defense-fallback',{wave:Math.min(d.wave+1,waves),gate:0,presence:d.presence,
      seconds:d.recoverySeconds,raid:d.raid,raids:d.raids,tier:d.plan?.tier??null,cue:d.cue});
  }
  d.wait=AFTERMATH_SECONDS;
}

// ctx: {inTown, pause, api:{spawn,remove,hp,damage,move,emit}}
export function stepDefense(d,dt,ctx={}){
  if(!d||!finite(dt)||dt<=0)return d;
  const api=ctx.api;if(!api)return d;
  if(!d.suspend)d.grace=Math.max(0,d.grace-dt);
  const calm=!!ctx.inTown&&!ctx.pause&&!d.suspend&&d.grace<=0;
  if(d.phase==='quiet'){
    quietPlan(d);
    // Default for the starter period: the ordinal cannot move and no alarm rings.
    if(d.plan.blocked){
      if(!d.blockedNotice){d.blockedNotice=true;api.emit('defense-blocked',{reason:d.plan.reason,raid:d.raid});}
      return d;
    }
    d.blockedNotice=false;
    if(!calm)return d;
    d.wait-=dt;
    if(d.wait>0)return d;
    beginAlarm(d,api);return d;
  }
  if(d.phase==='alarm'){
    // An alarm already rung is not cancelled by walking out; it just waits.
    if(calm){d.attended=true;d.presence='present';}
    if(!ctx.pause)d.alarm-=dt;
    if(d.alarm<=0)spawnWave(d,api);
    return d;
  }
  if(d.phase==='repelled'||d.phase==='fallback'){
    d.wait-=dt;
    if(d.wait>0)return d;
    d.phase='recovery';
    d.wait=d.recoverySeconds||recoverySeconds(d);
    api.emit('defense-recovery',{resolved:d.resolved,presence:d.presence,seconds:d.wait,raid:d.raid,raids:d.raids});
    return d;
  }
  if(d.phase==='recovery'){
    d.wait-=dt;
    if(d.wait>0)return d;
    d.phase='quiet';d.resolved=null;d.announced=false;d.rewarded=false;
    d.wait=cooldown(d._counter,d.forced);d.raiders=[];d.wave=0;d.gate=d.gateMax;
    d.presence=null;d.attended=false;d.recoverySeconds=0;d.interrupted=false;d.restoredNote='';
    d.raidCleared=false;d.blockedNotice=false;
    quietPlan(d);
    api.emit('defense-quiet',{wait:Math.round(d.wait),raid:d.raid,raids:d.raids});
    return d;
  }
  // wave
  if(calm){d.attended=true;d.presence='present';}
  else if(d.attended)d.presence='absent';
  d.age+=dt;
  let alive=0;
  for(const r of d.raiders){
    if(!r.alive)continue;
    r.age+=dt;
    r.z=Math.min(GATE_LINE+1.1,r.z+1.05*dt);
    r.x=r.x0+Math.sin(r.age*1.12+r.slot)*.9;
    const hp=api.hp(r.id);
    if(hp<=0){r.alive=false;api.move(r.id,r.x,r.z,r.kind==='skipper'?.55*Math.abs(Math.sin(3.2*r.age)):0);continue;}
    alive++;
    api.move(r.id,r.x,r.z,r.kind==='skipper'?.55*Math.abs(Math.sin(3.2*r.age)):0);
    if(r.z>GATE_LINE+.15)d.gate=Math.max(0,d.gate-1.55*dt);
  }
  if(!alive){
    if(d.wave+1<Math.max(1,d.waves?.length??0)){d.wave++;spawnWave(d,api);return d;}
    endRaid(d,'repelled',api,calm);return d;
  }
  d.next-=dt;
  // The town keeps firing while the player is away, just slower and less often.
  if(d.next<=0&&!ctx.pause){
    const pace=ALLY_INTERVAL[d.presence==='absent'?'absent':'present'];
    d.next=pace.min+rng(d._counter)*(pace.max-pace.min);
    const target=d.raiders.find(r=>r.alive&&api.hp(r.id)>0);
    if(target){
      api.damage(target.id,1);d.allyHits++;
      api.emit('defense-ally',{id:target.id,presence:d.presence});
    }
  }
  if(d.gate<=0){
    d.gate=0;
    endRaid(d,'fallback',api,calm);
  }
  return d;
}
