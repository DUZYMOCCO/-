import {heightAt} from '../03_field/world.js';
// Private trial: default routes never instantiate this encounter.
import {createEncounters, tick, encounterView, claimLoot} from '../04_encounters/encounters.js';
import {ENTRY_ROUTE} from './tidewalk-data.js';
import {anchorDistances,positionOn,routeLength} from './tidewalk-model.js';
const at=ENTRY_ROUTE.points[ENTRY_ROUTE.anchors.eastBend];
export const CACHE_ROUTE=Object.freeze({id:'east-cache',name:'ミナトの脇道',points:Object.freeze([at,Object.freeze([442,-270]),Object.freeze([448,-275])])});
export const CACHE_SITE=Object.freeze({id:'east-cache-limpet',kind:'limpet',x:454,z:-275});
const length=routeLength(CACHE_ROUTE), fork=anchorDistances(ENTRY_ROUTE).eastBend;
const hooks={heightAt};
const camp=()=>createEncounters({spawns:[CACHE_SITE],safeZones:[]});
const atFork=main=>main.phase==='outbound'&&Math.abs(main.distance-fork)<=1;
export function createPortCache(){
  let battle=camp(),phase='main',d=0,collected=false;
  const position=()=>({...positionOn(CACHE_ROUTE,d),...(phase==='encounter'?{heading:Math.PI/2}:{}),speed:0});
  function snapshot(){
    return {phase,onBranch:phase!=='main',distance:d,length,collected,
      stage:{name:'ミナトの流木置き場',note:'フタヤドが漂着箱のそばにいる。引き返せば本道へ戻れる。'},
      position:position(),battle:phase==='encounter'?encounterView(battle,position(),hooks):null};
  }
  return {
    snapshot,
    canEnter(main){return phase==='main'&&atFork(main);},
    enter(main){if(!this.canEnter(main))return false; if(battle.hp<=0&&!collected)battle=camp();phase='approach';d=0;return true;},
    advance(m){if(phase==='approach'){
      d=Math.min(length,d+Math.max(0,Number(m)||0));if(d===length)phase='encounter';
    }else if(phase==='retreat'){
      d=Math.max(0,d-Math.max(0,Number(m)||0));if(d===0)phase='main';
    }},
    retreat(){if(phase==='main')return false;phase=d===0?'main':'retreat';return true;},
    fight(seconds,actions={}){
      if(phase!=='encounter'||battle.hp<=0||collected||!battle.enemies.some(e=>e.hp>0))return;
      tick(battle,seconds,position(),actions,hooks);
    },
    collect(){
      if(phase!=='encounter'||collected||battle.enemies.some(e=>e.hp>0))return null;
      const reward=claimLoot(battle,position(),hooks);
      if(reward)collected=true;return reward;
    },
    reset(){battle=camp();phase='main';d=0;collected=false;}
  };
}
