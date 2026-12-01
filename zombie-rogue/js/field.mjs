import {createBase,buildBase,beginDefense,advanceDefense,reliefHp} from './base.mjs';
import {createSurvival,craft,scavenge,tickSurvival} from './survival.mjs';
import {resupplyAmmo} from './combat.mjs?v=2';
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export function createField(map){return {sites:sites(map),stock:createSurvival(),base:createBase(),defending:false,held:0,kills:0,time:0,reason:'',message:'青い塔が拠点。黄色い標識で物資を探そう。'};}
export function act(f,g,id){
 if(f.reason)return false;
 if(['wall','infirmary','raid'].includes(id)){
  if(distance(f.sites[0],g.pos)>4 || f.defending)return false;
  if(id==='raid'){beginDefense(f.base,f.held+1);f.defending=true;return true;}
  return buildBase(f.base,f.stock,id);
 }
 if(id==='medkit' && g.hp>=g.maxHp)return false;
 if(!craft(f.stock,id))return false;
 if(id==='medkit')g.hp=Math.min(g.maxHp,g.hp+35);
 return true;
}
export function stepField(f,g,dt,rng=Math.random){
 if(f.reason)return; f.time+=dt;
 if(tickSurvival(f.stock,dt)){f.reason='感染が限界に達した';return;}
 const kills=Math.max(0,g.kills-f.kills); f.kills=g.kills;
 if(kills>0){
  for(let n=0;n<kills;n++)f.message=scavenge(f.stock,rng);
  resupplyAmmo(g,0.35*kills);
 }
 for(const s of f.sites.slice(1)){
  const near=distance(s,g.pos)<3;
  if(near && !s.inside && !(s.ready>f.time)){s.ready=f.time+45;f.message=s.name+'：'+scavenge(f.stock,rng);resupplyAmmo(g,1);}
  s.inside=near;
 }
 if(!f.defending)return;
 const home=f.sites[0],threat=g.zombies.filter(z=>z.alive && distance(z,home)<15).length;
 const localKills=distance(g.pos,home)<15?kills:0;
 if(!threat && !localKills)return;
 const result=advanceDefense(f.base,dt,threat,localKills);
 if(result==='lost'||f.base.hp<=0){f.defending=false;f.reason='無線拠点が陥落した';}
 else if(result==='held'){f.defending=false;f.held++;g.hp=Math.min(g.maxHp,g.hp+reliefHp(f.base));resupplyAmmo(g,2);f.message='襲撃をしのいだ！ 探索を続けよう。';}
}
export function sites(map){
 return [{id:'home',name:'無線拠点',x:map.playerStart.x,z:map.playerStart.z},
 {id:'north',name:'北通りの倉庫',x:0,z:-24}, {id:'west',name:'西の資材置場',x:-24,z:0},
 {id:'east',name:'東の配送所',x:24,z:24}];
}
