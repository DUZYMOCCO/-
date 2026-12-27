// 北門を襲う鉄の群れ（レイド）の進行規則。DOM・描画・保存・時計に依存しない。
// A raid is one distinct defence event. Its waves are parts of that one raid, so a
// reload, a retry or a later wave never advances the ordinal twice. The ordinal is
// anonymous: it only counts how many distinct raids were completed.
import {CATALOG} from './catalog.js';

export const RAID_STORY_KEY='metal-tank-trial-20261226:raid-story:v1';
// Simultaneous budget: one small body counts 1, a medium 2, the late large 5.
export const CREATURE_BUDGET=Object.freeze({small:1,medium:2,large:5});
export const SIMULTANEOUS_BUDGET=8;
export const MAX_ORDINAL=9999;
export const RAID_CUES=Object.freeze({small:'chitter',medium:'drum',large:'horn'});
export const RAID_CUE_TEXT=Object.freeze({
  chitter:'警鐘！ 北の道に小型の群れ',
  drum:'警鐘！ 北の道に中型の群れ',
  horn:'警鐘！ 北の道に大型の気配'
});
export const SMALL_KINDS=Object.freeze(['rustling','skipper','burrower','flicker','limpet']);
// Medium kinds without a permanent seal, so a raid can still be cleared at the seat.
export const MEDIUM_KINDS=Object.freeze(['broadback','budlord','bobbin']);
const SMALL_COUNTS=Object.freeze([3,4,5]);
const MIXED_SIZES=Object.freeze([
  Object.freeze(['small','small','medium']),
  Object.freeze(['medium','small','small']),
  Object.freeze(['small','medium','medium']),
]);
// One large lead, then a mix of small and medium. Only after the story flag.
const LARGE_SIZES=Object.freeze([
  Object.freeze(['large','small','small']),
  Object.freeze(['medium','small','small']),
  Object.freeze(['medium','medium','small']),
]);
const finite=n=>Number.isFinite(n);
const whole=(n,lo,hi)=>Math.max(lo,Math.min(hi,Math.trunc(finite(n)?n:lo)));
function seedMix(seed,salt){
  let h=(seed>>>0)^Math.imul((salt|0)+1,2654435761);h>>>=0;
  h=Math.imul(h^(h>>>15),2246822519)>>>0;
  h=Math.imul(h^(h>>>13),3266489917)>>>0;
  return (h^(h>>>16))>>>0;
}
const pick=(pool,seed,salt)=>pool[seedMix(seed,salt)%pool.length];
function kind(size,seed,salt){
  if(size==='large')return pick(['cloudray','tideback'],seed,salt);
  return size==='medium'?pick(MEDIUM_KINDS,seed,salt):pick(SMALL_KINDS,seed,salt);
}
function buildWaves(tier,seed,raid){
  if(tier==='small')
    return SMALL_COUNTS.map((count,w)=>Array.from({length:count},(_,i)=>
      ({kind:pick(SMALL_KINDS,seed,raid*131+w*17+i)})));
  const layout=tier==='large'?LARGE_SIZES:MIXED_SIZES;
  return layout.map((sizes,w)=>sizes.map((size,i)=>
    ({kind:kind(size,seed,raid*131+w*17+i)})));
}
// Cost of one wave in simultaneous bodies. Used by the defence spawner and tests.
export function waveBudget(wave){
  if(!Array.isArray(wave))return 0;
  return wave.reduce((n,member)=>n+(CREATURE_BUDGET[CATALOG[member?.kind]?.size]??1),0);
}
// Starter blocks every raid. Raids 1-2 are small only, 3-4 add medium, and a late
// raid gains its single large lead only when the story eligibility flag is explicit.
export function raidTier({raid=1,starter=false,storyEligible=false,forced=false}={}){
  const n=whole(raid,1,MAX_ORDINAL+1);
  if(starter===true&&forced!==true)return 'blocked';
  if(n<=2)return 'small';
  if(n<=4)return 'mixed';
  return storyEligible===true?'large':'mixed';
}
export function planAt(raid,{seed=0,starter=false,storyEligible=false,forced=false}={}){
  const n=whole(raid,1,MAX_ORDINAL+1);
  const tier=raidTier({raid:n,starter,storyEligible,forced});
  const blocked=tier==='blocked';
  const cue=blocked?null:tier==='large'?RAID_CUES.large:tier==='mixed'?RAID_CUES.medium:RAID_CUES.small;
  const waves=blocked?[]:buildWaves(tier,seed>>>0,n).map(w=>Object.freeze(w.map(m=>Object.freeze({...m}))));
  const composition=[...new Set(waves.flatMap(w=>w.map(m=>CATALOG[m.kind]?.size).filter(Boolean)))];
  return Object.freeze({raid:n,blocked,reason:blocked?'starter':null,tier,story:tier==='large',
    cue,budget:SIMULTANEOUS_BUDGET,
    completed:whole(n-1,0,MAX_ORDINAL),starterFlag:starter===true,storyEligible:storyEligible===true,
    composition:Object.freeze(composition),waves:Object.freeze(waves)});
}
export function raidPlan({completed=0,seed=0,starter=false,storyEligible=false,forced=false}={}){
  return planAt(whole(completed,0,MAX_ORDINAL)+1,{seed,starter,storyEligible,forced});
}
// The story flag is explicit: a story beat (or the dev query) turns it on.
export function readRaidStory(storage){
  try{const v=storage?.getItem(RAID_STORY_KEY);return v==='1'||v==='on';}catch{return false;}
}
export function writeRaidStory(storage,on){
  try{if(!storage)return false;storage.setItem(RAID_STORY_KEY,on?'on':'off');return true;}catch{return false;}
}
export function devRaidStory(search){
  try{return new URLSearchParams(search).get('dev-raid-story')==='1';}catch{return false;}
}
export function devRaidOrdinal(search){
  try{
    const q=new URLSearchParams(search),raw=q.get('dev-raid-raids');
    if(raw===null)return null;
    const n=Number(raw);
    return finite(n)&&n>=0?whole(n,0,MAX_ORDINAL):null;
  }catch{return null;}
}
export function raidStoryEligible(search,storage){return devRaidStory(search)||readRaidStory(storage);}
