// Arcade tuning for fictional creatures; use only the vehicle's committed movement.
const limit=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
export function impactHits(from,to,dt,kit,enemies,catalog,canReach=()=>true){
  if(!from||!(dt>0&&dt<=.05)||to.townSeat)return [];
  const dx=to.x-from.x,dz=to.z-from.z,speed=Math.hypot(dx,dz)/dt;
  if(!(speed>=2.4&&speed<=44))return []; // no stationary or checkpoint jumps
  const fx=Math.sin(to.heading),fz=-Math.cos(to.heading);
  const alignment=(dx*fx+dz*fz)/(speed*dt);
  if(alignment<.58)return []; // side scrapes and reverse are not charges
  const isRam=kit.front==='ram',nose=isRam?2.00:1.73;
  const ax=from.x+fx*nose,az=from.z+fz*nose;
  const width=.95*kit.bodyWidth;
  const power=.88*Math.sqrt(kit.impactMass/6)*Math.pow((speed*alignment-2.4)/4,1.55);
  if(!(power>.12))return [];
  const result=[];
  for(const e of enemies){
    const b=catalog[e.kind];
    if(e.hp<=0||!b||e.size!=='small'||e.buried||b.behavior==='glide'||e.lift>.85||
      e.outlawRole||e.id.startsWith('outlaw:'))continue;
    const x=e.x-ax,z=e.z-az,r=width+b.radius*.62;
    if(x*fx+z*fz<=0)continue;
    const t=limit((x*dx+z*dz)/(dx*dx+dz*dz),0,1);
    const offset=Math.hypot(x-dx*t,z-dz*t);
    // Charge only on entering contact; a continuing overlap doesn't deal damage.
    if(Math.hypot(x,z)<=r||offset>r||!canReach(e))continue;
    const across=Math.abs(x*fz-z*fx);
    const amount=Math.round(100*limit(power*(isRam?1.45:1)*(1-.55*limit(across/r,0,1)),0,12))/100;
    if(amount>=.15)result.push({enemy:e,amount,dx,dz,retain:kit.front==='bumper'?.97:.88});
  }
  return result;
}
