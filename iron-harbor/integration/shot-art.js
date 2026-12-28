// Presentation clock only; selection, damage and cooldown stay in the encounter
// simulation. The visible shot is drawn ONCE by cannon-ink (no near-plane mesh).
export function createShotArt(){
  const pending=[];
  function arrive(s){const p=s.track?.()??s.to;s.impact?.(p);}
  function fire(s){if(!s?.to||!Number.isFinite(s.duration))return false;
    if(pending.length===8)arrive(pending.shift());
    pending.push({...s,age:0});return true;}
  function update(dt){if(!Number.isFinite(dt)||dt<=0)return;
    for(let i=pending.length-1;i>=0;i--){const p=pending[i];p.age+=dt;
      if(p.age>=p.duration){pending.splice(i,1);arrive(p);}}}
  return {fire,update,dispose(){pending.length=0;}};
}

// The preview and the fired shell share this endpoint. Target eligibility
// remains with encounters. Open sky has a range limit but no detonation.
export function resolveCannonEnd({origin,yaw,pitch},target,field){
  if(target)return {end:target,landed:true,locked:true};
  const dx=Math.sin(yaw)*Math.cos(pitch),dy=Math.sin(pitch),dz=-Math.cos(yaw)*Math.cos(pitch);
  for(let n=3;n<=24;n++){
    const x=origin.x+dx*n,y=origin.y+dy*n,z=origin.z+dz*n;
    const floor=field.heightAt(x,z)+.14;
    const landed=y<=floor||(y<floor+2&&!!field.isBlocked?.(x,z,.1));
    if(landed||n===24)return {end:{x,y:Math.max(y,floor),z},landed,locked:false};
  }
}
