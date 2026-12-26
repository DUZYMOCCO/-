export const FOOT_HP=28, PARTNER_HP=18, EJECT_GRACE=2.25;
export const EVACUATION_KEY='metal-tank-trial-20261226:evacuation:v1';
const point=(p)=>({x:p.x,z:p.z});
export function newEvacuation(){
  return {mode:'vehicle',grace:0,hp:FOOT_HP,robot:{status:'seated',hp:PARTNER_HP,x:0,z:0},wreck:null};
}
export function eject(s,p){
  if(s.mode!=='vehicle')return false;
  s.mode='foot';s.hp=FOOT_HP;s.grace=EJECT_GRACE;s.wreck=point(p);
  if(s.robot.status==='seated'){
    s.robot.status='following';Object.assign(s.robot,point(p));
  }
  return true;
}
export function evacuationLanding(wreck,heading=0,blocked=()=>false){
  const f={x:Math.sin(heading),z:-Math.cos(heading)},r={x:Math.cos(heading),z:Math.sin(heading)};
  const at=(side,along)=>({x:wreck.x+side*r.x+along*f.x,z:wreck.z+side*r.z+along*f.z});
  // Prefer a door-side opening; try the other side or the ends when against a wall.
  const clear=(p,radius)=>!blocked(p.x,p.z,radius);
  const boy=[[3.25,0],[-3.25,0],[0,4.4],[0,-4.4],[3.25,3],[-3.25,3],[3.25,-3],[-3.25,-3]]
    .map(([side,along])=>at(side,along)).find(p=>clear(p,.5))??point(wreck);
  const robot=[-1.65,1.65,-2.35,2.35].map(n=>({x:boy.x+f.x*n,z:boy.z+f.z*n}))
    .find(p=>Math.hypot(p.x-wreck.x,p.z-wreck.z)>2.3&&clear(p,.35))??point(boy);
  return {boy,robot};
}
export function tickEvacuation(s,dt,p,blocked=()=>false){
  s.grace=Math.max(0,s.grace-dt);
  const r=s.robot;
  if(s.mode!=='foot'||r.status!=='following')return;
  const a=Number(p.heading)||0, tx=p.x-Math.sin(a)*1.9+Math.cos(a)*1.05, tz=p.z+Math.cos(a)*1.9+Math.sin(a)*1.05;
  const dx=tx-r.x,dz=tz-r.z,d=Math.hypot(dx,dz);
  if(d>5&&!blocked(tx,tz,.32)){r.x=tx;r.z=tz;return;}
  if(d>.01){
    const f=Math.min(1,5*dt/d),x=r.x+dx*f,z=r.z+dz*f;
    if(!blocked(x,z,.32)){r.x=x;r.z=z;}
    else if(!blocked(x,r.z,.32))r.x=x;
    else if(!blocked(r.x,z,.32))r.z=z;
  }
}
export function hurtOnFoot(s,loss,size,p){
  if(s.mode!=='foot'||s.grace>0)return null;
  const damage=size==='large'?FOOT_HP:size==='medium'?Math.max(15,Math.round(loss*1.25)):Math.max(6,Math.round(loss*.9));
  s.hp=Math.max(0,s.hp-damage);s.grace=.75;
  const r=s.robot;
  if(r.status==='following'&&Math.hypot(r.x-p.x,r.z-p.z)<3.5){
    r.hp=Math.max(0,r.hp-(size==='large'?PARTNER_HP:Math.ceil(damage*.65)));
    if(!r.hp)r.status='stranded';
  }
  if(!s.hp)s.mode='down';
  return {damage,hp:s.hp,down:s.mode==='down',stranded:r.status==='stranded'};
}
export function canRecoverPartner(s,p){
  const r=s.robot;
  return s.mode!=='down'&&r.status==='stranded'&&Math.hypot(r.x-p.x,r.z-p.z)<=3.2&&Math.abs(p.speed??0)<1.4;
}
export function recoverPartner(s,p){
  if(!canRecoverPartner(s,p))return false;
  s.robot.status='carried';return true;
}
export function dockEvacuation(s){
  const old=s.robot.status;
  s.mode='vehicle';s.wreck=null;s.grace=0;s.hp=FOOT_HP;
  if(old!=='stranded'){
    s.robot.status='seated';s.robot.hp=PARTNER_HP;
  }
  return old==='carried';
}
export function restoreStranded(s,storage){
  try{
    const r=JSON.parse(storage?.getItem(EVACUATION_KEY)??'null');
    if(r?.version!==1||!Number.isFinite(r.x)||!Number.isFinite(r.z)||Math.abs(r.x)>20000||Math.abs(r.z)>20000)return false;
    Object.assign(s.robot,{status:'stranded',hp:0,x:r.x,z:r.z});return true;
  }catch{return false;}
}
export function saveStranded(s,storage){
  try{
    if(!storage)return false;
    const r=s.robot;
    if(r.status==='stranded')storage.setItem(EVACUATION_KEY,JSON.stringify({version:1,x:r.x,z:r.z}));
    else storage.removeItem(EVACUATION_KEY);
    return true;
  }catch{return false;}
}