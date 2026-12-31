// Spectator driving only. Distances in metres, velocities in m/s, yaw zero faces +Z.
import { EXTERIOR_COLLIDERS, WORLD_BOUNDS, queryTownColliders } from './store-layout.js?v=67';

export const sedan = { w:.92, l:2.13 };
const clamp = (x,a,b)=>Math.max(a,Math.min(b,x));
const store = {id:'shop',minX:-6.25,maxX:6.25,minZ:-5.25,maxZ:5.18};
const fixed = [store,...EXTERIOR_COLLIDERS.filter(c=>!/^store_ext_|^ext_pole_|^ext_vending$|^ext_pylon_sign$/.test(c.id))];
const midX = (WORLD_BOUNDS.minX + WORLD_BOUNDS.maxX) * 0.5;
const midZ = (WORLD_BOUNDS.minZ + WORLD_BOUNDS.maxZ) * 0.5;
const spanX = (WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX) * 0.5 + 2;
const spanZ = (WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ) * 0.5 + 2;
fixed.push(
  { x: WORLD_BOUNDS.minX - 1, z: midZ, w: 1, l: spanZ },
  { x: WORLD_BOUNDS.maxX + 1, z: midZ, w: 1, l: spanZ },
  { x: midX, z: WORLD_BOUNDS.minZ - 1, w: spanX, l: 1 },
  { x: midX, z: WORLD_BOUNDS.maxZ + 1, w: spanX, l: 1 }
);

// Explicit breakaway fixtures release on contact; other fixtures retain
// their collision and deformation behaviour.
export function fixture(kind,x,z,w,l,bend,{breakaway=false,id}={}) {
  return {kind,id,x,z,w,l,low:kind==='rail',movable:true,damage:0,breakaway,broken:false,
    strike(e){
      if(this.broken)return;
      if(this.breakaway){
        this.broken=true;
        this.damage=Math.max(.06,e.strength);
        bend(-e.nx,-e.nz,e);
      }else if(e.strength>this.damage){
        this.damage=e.strength;
        bend(-e.nx*this.damage,-e.nz*this.damage);
      }
    },
    reset(){
      if(this.damage||this.broken)bend(0,0);
      this.damage=0;this.broken=false;
    }
  };
}

// A short ballistic hop followed by a tipped resting pose, with no runtime
// rigid body or fragments pool. Grounded poses remain in the original batches.
export function fixtureFall(started,now,distance,angle) {
  const t=clamp((now-started)/760,0,1), s=1-(1-t)**2;
  return {travel:s*distance,rise:Math.sin(Math.PI*t)*distance*.24,tilt:angle*s,done:t===1};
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

export function nearby(p,extra) {
  return fixed.concat(queryTownColliders(p.x,p.z,9),(extra||[]).filter(b=>!b.broken));
}

export function chaseDistance(p,extra) {
  const a={x:p.x,z:p.z,yaw:0,w:.26,l:.26};
  let dist=6.2;
  for(const b of nearby(p,extra)){
    if(b.broken||b.low||b.kind==='traffic')continue;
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
  const strength=b.breakaway ? clamp(speed/(b.kind==='wood'?38:72),.025,.5) : clamp((speed-1.4)/19,0,1);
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
  if (b.strike) {
    b.strike(event);
    if(!kind.startsWith('shop-') || b.broken) game.hasTownDamage = true;
  }
}

export function computeRoadGrade(x, z, yaw, getGroundY, sampleSpan = 2.2) {
  if (typeof getGroundY !== 'function') return 0;
  const s = Math.sin(yaw);
  const c = Math.cos(yaw);
  const frontY = getGroundY(x + s * sampleSpan, z + c * sampleSpan);
  const rearY = getGroundY(x - s * sampleSpan, z - c * sampleSpan);
  const g = (frontY - rearY) / (sampleSpan * 2);
  return clamp(g, -0.35, 0.35);
}

function shoveTraffic(b,p,s,c,speed){
  const offset=(b.x-p.x)*c-(b.z-p.z)*s;
  const side=offset<0?-1:1;
  const angle=(b.yaw||0)-p.carYaw;
  const half=b.w*Math.abs(Math.cos(angle))+b.l*Math.abs(Math.sin(angle));
  const clear=Math.max(.15,sedan.w+half+.22-Math.abs(offset));
  b.shoveAside?.(side*c,-side*s,speed,clear);
}

export function driveStep(game,dt,trial=null) {
  const p=game.player,d=p.damage;
  d.lock=Math.max(0,d.lock-dt);d.kick*=Math.exp(-8*dt);d.roll*=Math.exp(-7*dt);
  const s=Math.sin(p.carYaw),c=Math.cos(p.carYaw);
  // Real-terrain slope physics: uphill drag, downhill coasting, brake hill-hold.
  const surface=game.getDriveSurfaceY ?? game.getGroundY;
  if (typeof surface === 'function') {
    const grade = computeRoadGrade(p.x, p.z, p.carYaw, surface);
    p.elevationM = surface(p.x, p.z);
    p.gradePct = grade * 100;
    const hillHold = p.braking && Math.abs(p.carSpeed) < 0.85 && !p.lastDriveInput;
    if (hillHold) {
      p.carSpeed = 0;
    } else if (Math.abs(grade) > 0.002) {
      const slopeAccel = -9.81 * grade * 1.15;
      p.carSpeed = clamp(p.carSpeed + slopeAccel * dt, -9.5, 29.0);
    }
  } else {
    p.gradePct = 0;
  }
  const slip=(p.slip||0)*Math.exp(-4*dt);
  let vx=s*p.carSpeed+c*slip,vz=c*p.carSpeed-s*slip;
  const bodies=nearby(p,game.roadBodies);
  // Debris changes the visual ride, not the throttle. Apply vertical lift once
  // regardless of how many pieces overlap or how many sweep passes run.
  let lift=0;
  const car={x:p.x,z:p.z,yaw:p.carYaw,...sedan};
  for(const b of bodies){
    if(b.kind!=='rubble'||b.broken)continue;
    const hit=sweepBox(car,b,vx*dt,vz*dt);
    if(!hit)continue;
    const depth=clamp(hit.depth/.48,0,1);

    lift=Math.max(lift,clamp(b.rideHeight??.38,.13,.52)*depth);
  }

  p.rubbleRide=(p.rubbleRide||0)+(lift-(p.rubbleRide||0))*(1-Math.exp(-9*dt));
  // The measured route must keep moving through traffic and scenery. Detect
  // actual near-field contacts without applying their impulse to the test car.
  if(trial){
    const dx=s*Math.max(0,p.carSpeed)*dt,dz=c*Math.max(0,p.carSpeed)*dt;
    for(const b of bodies){
      if(b.broken || b.kind==='rubble' || trial.seen.has(b))continue;
      const hit=sweepBox(car,b,dx-(b.vx||0)*dt,dz-(b.vz||0)*dt);
      if(!hit)continue;
      trial.seen.add(b);
      const speed=Math.max(5,p.carSpeed,Math.hypot(s*p.carSpeed-(b.vx||0),c*p.carSpeed-(b.vz||0)));


      const event={type:'carImpact',trial:true,kind:b.kind||(b.bldId?'wall':'solid'),id:b.bldId||b.id,
        speed,x:p.x+dx*hit.t,z:p.z+dz*hit.t,nx:hit.nx,nz:hit.nz,strength:.55};
      if (b.kind==='traffic') shoveTraffic(b,p,s,c,speed);
      else if (b.strike) {
        b.strike(event);
        if(b.broken)game.hasTownDamage=true;
      }
      game.events.push(event);
      trial.hit(event);
    }
    p.x=clamp(p.x+dx,WORLD_BOUNDS.minX,WORLD_BOUNDS.maxX);
    p.z=clamp(p.z+dz,WORLD_BOUNDS.minZ,WORLD_BOUNDS.maxZ);
    p.slip=0;
    return;
  }
  let remaining=dt;
  let passThrough=null;
  for(let pass=0;pass<6;pass++) {
    const a={x:p.x,z:p.z,yaw:p.carYaw,...sedan};
    let hit=null;
    for(const b of bodies){
      if(passThrough?.has(b)||b.broken||b.kind==='rubble')continue;
      // NPC positions are the previous render's poses. Sweep relative to their travel.
      const h=sweepBox(a,b,(vx-(b.vx||0))*remaining,(vz-(b.vz||0))*remaining);
      if(h && (!hit || h.t<hit.t || h.depth>hit.depth))hit=h;
    }
    if(!hit){p.x+=vx*remaining;p.z+=vz*remaining;break;}
    const {nx,nz,t,depth,body}=hit;
    if(body.kind==='traffic'||body.movable||body.breakaway){
      const closing=-((vx-(body.vx||0))*nx+(vz-(body.vz||0))*nz);
      if(body.kind==='traffic' && (closing>.1||Math.hypot(vx,vz)>.15)){
        const first=!body.toss;
        shoveTraffic(body,p,s,c,Math.max(3,closing,Math.abs(p.carSpeed)));
        if(first) game.events.push({type:'carImpact',kind:'traffic',id:body.id,strength:.45,
          x:p.x+vx*remaining*t,z:p.z+vz*remaining*t});
      } else if(body.kind!=='traffic' && closing>.1 && (d.lock<=0||d.last!==body)){
        register(game,hit,closing);
        d.last=body;
      }
      (passThrough??=new Set()).add(body); // Bounded by the local bodies list.
      pass--;
      continue;
    }
    p.x+=vx*remaining*t+nx*(depth+.002);
    p.z+=vz*remaining*t+nz*(depth+.002);
    remaining*=1-t;
    const speed=-(vx*nx+vz*nz);
    const closing=speed+(body.vx||0)*nx+(body.vz||0)*nz;
    if(closing>1.6 && (d.lock<=0||d.last!==body)){
      register(game,hit,closing);
      d.last=body;
      if(body.broken)continue;
    }
    // Keep tangent velocity when grazing; intact buildings still have real collision.
    if(speed>0){
      const impulse=speed*(speed>3?1.18:1);
      vx+=nx*impulse;vz+=nz*impulse;
    }
  }
  p.carSpeed=vx*s+vz*c;
  p.slip=vx*c-vz*s;
}

// Avoidance remains on the navigation layer. A real impact hands off to the rigid-body world.
export function pedestrianStep(actor,x,z,car,dt,sim,shop=false,yaw=0,nodes=null) {
  const r=actor.reaction ??= {x:0,z:0,active:false,alert:0};
  if(r.active)return r;
  r.alert=Math.max(0,r.alert-dt);
  if(!r.alert){
    // Walk back from the actual landing point, even when the collision moved us several metres.
    const distance=Math.hypot(r.x,r.z);
    const k=distance>0?Math.max(0,1-dt*1.55/distance):0;
    r.x*=k;r.z*=k;
    if(r.returning){
      if(k)r.yaw=Math.atan2(-r.x,-r.z);
      else r.returning=false;
    }
  }
  if(!car)return r;
  const s=Math.sin(car.carYaw),c=Math.cos(car.carYaw);
  const dx=x+r.x-car.x,dz=z+r.z-car.z;
  const along=dx*s+dz*c,side=dx*c-dz*s;
  const speed=Math.abs(car.carSpeed),sign=car.carSpeed<0?-1:1;
  const ahead=along*sign,dir=side<0?-1:1;
  if(Math.abs(along)<2.45 && Math.abs(side)<1.21) {
    if(sim && speed>3.3 && ahead>-.15){
      const impact={car,speed,dx:s*sign,dz:c*sign,side:dir*sign,nodes,stride:Math.sin(actor.phase??actor.animTime??0)*.26};
      sim.start(actor,shop,x+r.x,z+r.z,r.alert?r.yaw:yaw,impact);

    }else{
      r.alert=.5;r.yaw=Math.atan2(-dx,-dz);
      const push=dir*1.34-side;
      r.x+=push*c;r.z-=push*s;
    }
  }else if(ahead>2 && ahead<3+speed*.65 && speed>2 && Math.abs(side)<2.05){
    r.notice=r.alert?(r.notice||0)+dt:dt;
    r.alert=.55;r.yaw=Math.atan2(-dx,-dz);
    const step=r.notice<.32 ? .45:2.7;
    r.x+=dir*c*dt*step;r.z-=dir*s*dt*step;
  }
  return r;
}
