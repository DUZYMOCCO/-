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
