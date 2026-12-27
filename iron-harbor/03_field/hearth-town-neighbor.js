import * as T from './vendor/three.module.min.js';
import {Batch} from './geometry.js';
import {PROFILES} from './hearth-citizen-roster.js';
import {renderCitizen} from './hearth-citizen-art.js';
const lines=['今日はスープが温かいね。','空いた器、こっちに置くよ。','洗濯物、あとで取り込むよ。'];
const points=[[-2.18,2.75],[-2.18,-.1],[-1.85,-1.63]];
const frameCount=12,stride=1.05;
export function neighborFeet(phase){
 return [0,.5].map(offset=>{
   const u=((phase+offset)%1+1)%1;
   if(u<.56)return {z:stride*(.28-u),lift:0};
   const swing=(u-.56)/.44;
   return {z:stride*(-.28+.56*(swing*swing*(3-2*swing))),lift:.105*Math.sin(Math.PI*swing)};
 });
}
export function makeTownNeighbor(scene,random=Math.random){
 const p=PROFILES.neighbor, scale=p.h/1.75;
 function pose(feet){const b=new Batch();b.at(0,0,0,0,scale);renderCitizen(b,p,feet);return b;}
 const rest=pose(null);
 const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
 const m=rest.mesh(mat,'Hearth • walking neighbor');
 const geom=m.geometry,pos=geom.attributes.position,normal=geom.attributes.normal;
 geom.setAttribute('color',geom.getAttribute('pigment'));
 const base=Float32Array.from(pos.array),baseNormal=Float32Array.from(normal.array);
 const samples=Array.from({length:frameCount},(_,i)=>pose(neighborFeet(i/frameCount)));
 if(samples.some(f=>f.p.length!==base.length))throw Error('Neighbor gait topology mismatch');
 const shadow=new T.Mesh(new T.CircleGeometry(.22,14),new T.MeshBasicMaterial({color:0x2c2115,transparent:true,opacity:.27,depthWrite:false}));
 shadow.rotation.x=-Math.PI/2;shadow.scale.y=.72;
 scene.add(m,shadow);
 let [x,z]=points[0],to=1,dir=1,wait=4+random()*4,walk=0,yaw=.50,blend=0;
 let cooldown=2+random()*3,spoken=-1,expires=0,text='';
 return {
 update(dt,viewer,mayTalk){
  let moved=0;
  if(wait>0)wait=Math.max(0,wait-dt);
  else{
   const [tx,tz]=points[to],dx=tx-x,dz=tz-z,dist=Math.hypot(dx,dz);
   const ahead=Math.hypot(viewer.x-(x+dx*.26),viewer.z-(z+dz*.26));
   if(ahead>.75&&dist>.004){
    moved=Math.min(dist,.73*dt);
    x+=moved*dx/dist;z+=moved*dz/dist;
    const goal=Math.atan2(dx,dz),d=goal-yaw;
    yaw+=Math.atan2(Math.sin(d),Math.cos(d))*Math.min(1,dt*8);
   }
   if(dist<=.018){
    if(to===points.length-1)dir=-1;else if(to===0)dir=1;
    to+=dir;wait=1.8+random()*3.8;
   }
  }
  walk=(walk+moved/(stride*scale))%1;
  const nextBlend=T.MathUtils.lerp(blend,Number(moved>0),Math.min(1,dt*13));
  if(nextBlend>.001||blend>.001){
   const f=walk*frameCount,i=Math.floor(f),a=samples[i],b=samples[(i+1)%frameCount],mix=f-i;
   const ap=a.p,bp=b.p,an=a.n,bn=b.n;
   for(let j=0;j<base.length;j++){
    pos.array[j]=T.MathUtils.lerp(base[j],T.MathUtils.lerp(ap[j],bp[j],mix),nextBlend);
    normal.array[j]=T.MathUtils.lerp(baseNormal[j],T.MathUtils.lerp(an[j],bn[j],mix),nextBlend);
   }
   pos.needsUpdate=true;normal.needsUpdate=true;
  }
  blend=nextBlend;
  m.position.set(x,.018,z);m.rotation.y=yaw;
  shadow.position.set(x,.024,z);
  cooldown-=dt;expires-=dt;
  if(!mayTalk||Math.hypot(x-viewer.x,z-viewer.z)>4.3) return '';
  if(cooldown<=0&&mayTalk){
   spoken=(spoken+1+Math.floor(random()*(lines.length-1)))%lines.length;
   text=lines[spoken];expires=3.05;cooldown=17+random()*11;
  }
  return expires>0?text:'';
 },
 dispose(){for(const mesh of [m,shadow]){mesh.removeFromParent();mesh.geometry.dispose();mesh.material.dispose();}}
 };
}
// --- Shared garage candidate -----------------------------------------------
// One existing resident (the mechanic already on the garage roster) leaves his
// post for a short errand to the workbench and comes back. This is not the
// nagaya walk above: the route is a fixed two-leg side lane (never entering
// the central footway or a parked vehicle), there is no speech, the pause at
// the bench has its own reason, and the step itself is slower with a shorter
// stride, longer stance and lower lift. No new art: the same mechanic profile
// and renderCitizen body are re-posed from the existing geometry.
export const GARAGE_ERRAND_OWNER='mechanic';
export const GARAGE_ERRAND=Object.freeze({
 owner:GARAGE_ERRAND_OWNER,
 // [home post, lane corner clear of the parked right-front car, bench approach]
 route:Object.freeze([Object.freeze({x:3.35,z:4.19}),Object.freeze({x:3.22,z:5.72}),Object.freeze({x:4.55,z:6.12})]),
 homeYaw:-.54,benchYaw:.662,
 speed:.58,stride:.84,duty:.64,lift:.062,bodyRadius:.32,
 restSeconds:2.6,workSeconds:2.4,settleSeconds:2.0
});
export function garageErrandFeet(phase){
 const {stride,duty,lift}=GARAGE_ERRAND;
 return [0,.5].map(offset=>{
  const u=((phase+offset)%1+1)%1;
  if(u<duty)return {z:stride*.32*(1-2*u/duty),lift:0};
  const swing=(u-duty)/(1-duty);
  return {z:stride*.32*(-1+2*(swing*swing*(3-2*swing))),lift:lift*Math.sin(Math.PI*swing)};
 });
}
export function makeGarageErrand(scene){
 const g=GARAGE_ERRAND,p=PROFILES[g.owner],scale=p.h/1.75;
 const frames=12;
 function pose(feet){const b=new Batch();b.at(0,0,0,0,scale);renderCitizen(b,p,feet);return b;}
 const rest=pose(null);
 const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
 const m=rest.mesh(mat,'Hearth • garage errand');
 const geom=m.geometry,pos=geom.attributes.position,normal=geom.attributes.normal;
 geom.setAttribute('color',geom.getAttribute('pigment'));
 const base=Float32Array.from(pos.array),baseNormal=Float32Array.from(normal.array);
 const samples=Array.from({length:frames},(_,i)=>pose(garageErrandFeet(i/frames)));
 if(samples.some(f=>f.p.length!==base.length))throw Error('Garage errand gait topology mismatch');
 const shadow=new T.Mesh(new T.CircleGeometry(.22,14),new T.MeshBasicMaterial({color:0x2c2115,transparent:true,opacity:.27,depthWrite:false}));
 shadow.rotation.x=-Math.PI/2;shadow.scale.y=.72;
 scene.add(m,shadow);
 const path=[g.route[0],g.route[1],g.route[2],g.route[1],g.route[0]];
 let x=g.route[0].x,z=g.route[0].z,yaw=g.homeYaw,phase='rest',timer=g.restSeconds,leg=0,walk=0,blend=0;
 return {
 update(dt){
  let moved=0,targetYaw=phase==='work'?g.benchYaw:g.homeYaw;
  if(phase==='rest'||phase==='work'||phase==='settle'){
   timer=Math.max(0,timer-dt);
   if(timer<=0){
    if(phase==='rest'){phase='out';leg=0;}
    else if(phase==='work'){phase='back';leg=2;}
    else {phase='rest';timer=g.restSeconds;}
   }
  }
  if(phase==='out'||phase==='back'){
   const next=path[leg+1],dx=next.x-x,dz=next.z-z,dist=Math.hypot(dx,dz);
   if(dist>.004){
    moved=Math.min(dist,g.speed*dt);
    x+=moved*dx/dist;z+=moved*dz/dist;
    targetYaw=Math.atan2(dx,dz);
   }
   if(dist<=.018||moved>=dist-1e-9){
    x=next.x;z=next.z;
    if(leg===1){phase='work';timer=g.workSeconds;}
    else if(leg===3){phase='settle';timer=g.settleSeconds;}
    leg++;
   }
  }
  const turn=Math.atan2(Math.sin(targetYaw-yaw),Math.cos(targetYaw-yaw));
  yaw+=turn*Math.min(1,dt*6.5);
  walk=(walk+moved/(g.stride*scale))%1;
  const nextBlend=T.MathUtils.lerp(blend,Number(moved>0),Math.min(1,dt*11));
  if(nextBlend>.001||blend>.001){
   const f=walk*frames,i=Math.floor(f),a=samples[i],b=samples[(i+1)%frames],mix=f-i;
   const ap=a.p,bp=b.p,an=a.n,bn=b.n;
   for(let j=0;j<base.length;j++){
    pos.array[j]=T.MathUtils.lerp(base[j],T.MathUtils.lerp(ap[j],bp[j],mix),nextBlend);
    normal.array[j]=T.MathUtils.lerp(baseNormal[j],T.MathUtils.lerp(an[j],bn[j],mix),nextBlend);
   }
   pos.needsUpdate=true;normal.needsUpdate=true;
  }
  blend=nextBlend;
  m.position.set(x,.018,z);m.rotation.y=yaw;
  shadow.position.set(x,.024,z);
 },
 get state(){return {x,z,yaw,phase,leg,walk,blend};},
 dispose(){for(const mesh of [m,shadow]){mesh.removeFromParent();mesh.geometry.dispose();mesh.material.dispose();}}
 };
}
