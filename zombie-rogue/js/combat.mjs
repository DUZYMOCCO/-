import {hordeCap} from './survival.mjs';
// Patch the instance, never the shared prototype or the original wave rules.
export function connectCombat(game,field,meanFrame){
 const waves=game.updateWaves,damage=game.damagePlayer,cap=game.aliveCap;
 game.aliveCap=()=>hordeCap(Math.max(1,game.wave),meanFrame());
 game.updateWaves=function(dt){
  const wave=this.wave; waves.call(this,dt);
  if(this.wave> wave){const extra=Math.min(this.aliveCap(),10+this.wave*3);this.queue.push(...Array(extra).fill('walker'));this.spec={...this.spec,spawnGap:Math.max(.17,this.spec.spawnGap*.55)};}
 };
 game.damagePlayer=function(d,z){damage.call(this,d/(1+.16*field().stock.armor),z);};
 return ()=>{game.aliveCap=cap;game.updateWaves=waves;game.damagePlayer=damage;};
}
