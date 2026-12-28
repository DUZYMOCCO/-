// Spectator driving only. Distances in metres, velocities in m/s, yaw zero faces +Z.
import { EXTERIOR_COLLIDERS, WORLD_BOUNDS, queryTownColliders } from './store-layout.js?v=24';

export const sedan = { w:.92, l:2.13 };
const clamp = (x,a,b)=>Math.max(a,Math.min(b,x));
const store = {id:'shop',minX:-6.25,maxX:6.25,minZ:-5.25,maxZ:5.18};
const fixed = [store,...EXTERIOR_COLLIDERS.filter(c=>!/^store_ext_|^ext_pole_|^ext_vending/.test(c.id))];
const limit = WORLD_BOUNDS.maxX;
for(const sign of [-1,1]) {
  fixed.push({x:sign*(limit+1),z:0,w:1,l:limit+2},{x:0,z:sign*(limit+1),w:limit+2,l:1});
}

// Only driving uses these fixtures. Keep the footing solid after a bend.
export function fixture(kind,x,z,w,l,bend) {
  return {kind,x,z,w,l,low:kind==='rail',damage:0,
    strike(e){
      if(e.strength<=this.damage)return;
      this.damage=e.strength;
      bend(-e.nx*this.damage,-e.nz*this.damage);
    },
    reset(){if(this.damage)bend(0,0);this.damage=0;}
  };
}

export function newDamage() {
  return {front:0,rear:0,left:0,right:0,kick:0,roll:0,lock:0,serial:0};
}

// Continuous SAT: intersect the time intervals on both sets of box axes.
// Negative entry means an existing overlap (steering, spawn or restoration).
export function sweepBox(a, b, dx, dz) {
  const x=b.x ?? (b.minX+b.maxX)*.5, z=b.z ?? (b.minZ+b.maxZ)*.5;
  const w=b.w ?? (b.maxX-b.minX)*.5, l=b.l ?? (b.maxZ-b.minZ)*.5;
  const u=a.x-x, v=a.z-z;
  const reach=a.w+a.l+w+l;
  if(Math.abs(u)>reach+Math.abs(dx)||Math.abs(v)>reach+Math.abs(dz))return null;
  const s=Math.sin(a.yaw), c=Math.cos(a.yaw), h=Math.sin(b.yaw||0), k=Math.cos(b.yaw||0);
  let enter=-Infinity,exit=1,nx=0,nz=0,depth=Infinity,ox=0,oz=0;
  for(const [i,j] of [[k,-h],[h,k],[c,-s],[s,c]]) {
    const r=a.w*Math.abs(c*i-s*j)+a.l*Math.abs(s*i+c*j)+w*Math.abs(k*i-h*j)+l*Math.abs(h*i+k*j);
    const d=u*i+v*j, speed=dx*i+dz*j;
    const gap=r-Math.abs(d);
    if(gap<depth){depth=gap;ox=i*(d<0?-1:1);oz=j*(d<0?-1:1);}
    if(Math.abs(speed)<1e-9){if(gap<=0)return null;continue;}
    const sign=speed>0?-1:1;
    const t=(sign*r-d)/speed;
    if(t>enter){enter=t;nx=sign*i;nz=sign*j;}
    exit=Math.min(exit,(-sign*r-d)/speed);
    if(enter>exit)return null;
  }
  if(depth>0)return {t:0,nx:ox,nz:oz,depth,body:b};
  if(enter<0||exit<0)return null;
  return {t:enter,nx,nz,depth:0,body:b};
}

function nearby(p,extra) {
  return fixed.concat(queryTownColliders(p.x,p.z,9),extra||[]);
}

export function chaseDistance(p,extra) {
  const a={x:p.x,z:p.z,yaw:0,w:.26,l:.26};
  let dist=6.2;
  for(const b of nearby(p,extra)){
    if(b.low||b.kind==='traffic')continue;
    const hit=sweepBox(a,b,-Math.sin(p.yaw)*dist,-Math.cos(p.yaw)*dist);
    if(hit)dist=Math.max(0,hit.t*dist-.08);
  }
  return dist;
}

function register(game,hit,speed) {
  const p=game.player,d=p.damage,b=hit.body;
  const s=Math.sin(p.carYaw),c=Math.cos(p.carYaw);
  const forward=-(s*hit.nx+c*hit.nz),side=-(c*hit.nx-s*hit.nz);
  const end=Math.abs(forward)>.65;
  const zone=end?(forward>0?'front':'rear'):(side>0?'left':'right');
  const strength=clamp((speed-1.4)/19,0,1);
  d[zone]=Math.min(1,d[zone]+strength);
  d.kick=forward*strength;d.roll=side*strength;d.serial++;d.lock=.16;
  game.shakeTimer=Math.max(game.shakeTimer,.06+.19*strength);
  const kind=b.kind || (b.bldId?'wall':b.id?.startsWith('ext_car')?'metal':'solid');
  // Find the point on the contacted face, bounded by a short post or a corner.
  const ext=sedan.l*Math.abs(forward)+sedan.w*Math.abs(side);
  const x=clamp(p.x-hit.nx*ext,b.minX??-Infinity,b.maxX??Infinity);
  const z=clamp(p.z-hit.nz*ext,b.minZ??-Infinity,b.maxZ??Infinity);
  const event={type:b.bldId && speed>14.5?'carRamImpact':'carImpact',kind,id:b.bldId||b.id,
    speed,x,z,nx:hit.nx,nz:hit.nz,zone,strength,approach:p.carSpeed};
  game.events.push(event);
  b.strike?.(event);
}

export function driveStep(game,dt) {
  const p=game.player,d=p.damage;
  d.lock=Math.max(0,d.lock-dt);d.kick*=Math.exp(-8*dt);d.roll*=Math.exp(-7*dt);
  const s=Math.sin(p.carYaw),c=Math.cos(p.carYaw);
  const slip=(p.slip||0)*Math.exp(-4*dt);
  let vx=s*p.carSpeed+c*slip,vz=c*p.carSpeed-s*slip;
  const bodies=nearby(p,game.roadBodies);
  let remaining=dt;
  let involved=null;
  for(let pass=0;pass<6;pass++) {
    const a={x:p.x,z:p.z,yaw:p.carYaw,...sedan};
    let hit=null;
    for(const b of bodies){
      if(b===involved)continue;
      // NPC positions are the previous render's poses. Sweep relative to their travel.
      const h=sweepBox(a,b,(vx-(b.vx||0))*remaining,(vz-(b.vz||0))*remaining);
      if(h && (!hit || h.t<hit.t || h.depth>hit.depth))hit=h;
    }
    if(!hit){p.x+=vx*remaining;p.z+=vz*remaining;break;}
    const {nx,nz,t,depth,body}=hit;
    p.x+=vx*remaining*t+nx*(depth+.002);
    p.z+=vz*remaining*t+nz*(depth+.002);
    remaining*=1-t;
    if(body.kind==='traffic')involved=body;
    const speed=-(vx*nx+vz*nz);
    const closing=speed+(body.vx||0)*nx+(body.vz||0)*nz;
    if(closing>1.6 && (d.lock<=0||d.last!==body)){
      register(game,hit,closing);
      d.last=body;
    }
    // Keep tangent velocity when grazing. Stop creeping against a wall without repeated bounces.
    if(speed>0 || (body.kind==='traffic' && closing>0)){
      const impulse=body.kind==='traffic'?Math.max(0,closing*.61):speed*(speed>3?1.18:1);
      vx+=nx*impulse;vz+=nz*impulse;
    }
  }
  p.carSpeed=vx*s+vz*c;
  p.slip=vx*c-vz*s;
}

// Shared by the street crowd and outdoor customers. Store AI keeps its own route.
export function pedestrianStep(actor,x,z,car,dt) {
  const r=actor.reaction ??= {x:0,z:0,fall:0,alert:0};
  r.alert=Math.max(0,r.alert-dt); r.fall=Math.max(0,r.fall-dt);
  if(!r.alert&&!r.fall){r.x*=Math.exp(-2.5*dt);r.z*=Math.exp(-2.5*dt);}
  if(car) {
    const s=Math.sin(car.carYaw),c=Math.cos(car.carYaw);
    const dx=x+r.x-car.x,dz=z+r.z-car.z;
    const along=dx*s+dz*c,side=dx*c-dz*s;
    const ahead=along*(car.carSpeed<0?-1:1),speed=Math.abs(car.carSpeed);
    const dir=side<0?-1:1;
    if(!r.fall && ahead>2 && ahead<3+speed*.65 && speed>2 && Math.abs(side)<2.05) {
      r.alert=.55;r.yaw=Math.atan2(-dx,-dz);
      r.x+=dir*c*dt*2.9;r.z-=dir*s*dt*2.9;
    }
    if(Math.abs(along)<2.49 && Math.abs(side)<1.3) {
      r.alert=.5;if(!r.fall)r.yaw=Math.atan2(-dx,-dz);
      if(speed>3.3 && !r.fall){
        r.fall=2.35;r.dir=dir;r.yaw=car.carYaw;
        // Leave space around a parked car or storefront before choosing a landing side.
        const clear=sign=>{
          const a={x:x+r.x+c*(sign*2.35-side),z:z+r.z-s*(sign*2.35-side),yaw:car.carYaw,w:1.1,l:.32};
          return !nearby(a).some(b=>sweepBox(a,b,0,0));
        };
        if(!clear(dir)&&clear(-dir))r.dir=-dir;
      }
      const push=(r.fall?r.dir*1.62:dir*1.36)-side;
      r.x+=push*c;r.z-=push*s;
    }
  }
  const t=2.35-r.fall;
  r.tilt=(r.dir||1)*1.48*Math.min(1,t/.32,r.fall/.72);
  r.lift=t<.42?Math.sin(t*Math.PI/.42)*.32:0;
  return r;
}
