// The encounter module remains the authority for cargo and pickup distance.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const TAU=Math.PI*2;
export const SALVAGE_MAX=72;
export const MAX_VACUUM_SECONDS=1.12;
export function scoopPose(dst,{x,z,heading},heightAt){
  dst.x=x+Math.sin(heading+Math.PI/2)*1.5;
  dst.z=z-Math.cos(heading+Math.PI/2)*1.5;
  dst.y=heightAt(x,z)+1.56;
  return dst;
}
export function suctionAt(out,p,tip,u){
  u=clamp(u);const t=u*u*(1.46-.46*u);
  const side=Math.sin(u*Math.PI)*p.lane;
  const dx=tip.x-p.sx,dz=tip.z-p.sz,d=Math.hypot(dx,dz)||1;
  out.x=p.sx+dx*t-dz/d*side;
  out.z=p.sz+dz*t+dx/d*side;
  out.y=p.sy+(tip.y-p.sy)*t+Math.sin(u*Math.PI)*p.arch;
  return out;
}
function salt(s){let n=17;for(const c of s)n=Math.imul(31,n)+c.charCodeAt(0)|0;return n;}
export function createSalvage(T,scene,heightAt,isBlocked=()=>false,onClank=()=>{}){
  const geom=new T.DodecahedronGeometry(1,0);
  const metal=new T.MeshStandardMaterial({color:0xffffff,roughness:.54,metalness:.23,emissive:0x503820,emissiveIntensity:.16});
  const flakes=new T.InstancedMesh(geom,metal,SALVAGE_MAX);
  flakes.name='Cargo fragments';flakes.count=0;flakes.visible=false;flakes.frustumCulled=false;
  flakes.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const g2=new T.TorusGeometry(.23,.046,4,16);
  const lipMat=new T.MeshBasicMaterial({color:0xffcc84,transparent:true,opacity:.8,depthWrite:false});
  const lip=new T.Mesh(g2,lipMat);lip.visible=false;scene.add(flakes,lip);
  const cache=new Map(),flights=[],newIds=new Set(),dummy=new T.Object3D(),c=new T.Color(),tip={};
  const pos={};let total=0,glow=0,peak=0,clanks=0;
  function make(d,airborne){
    const seed=salt(d.id),parts=[];
    const big=Object.values(d.materials??{}).reduce((a,b)=>a+b,0)>=4;
    const n=big?8:5;
    for(let i=0;i<n;i++){
      const spin=(i/n)*TAU+(seed%15)/7,rad=i===0?.36:.73+i*.18;
      let x=d.x+Math.cos(spin)*rad,z=d.z+Math.sin(spin)*rad;
      if(isBlocked(x,z,.24)){x=d.x;z=d.z;}
      const scale=i===0?(big?.53:.34):i===1?(big?.36:.23):.14+(i%3)*.035;
      const ground=heightAt(x,z)+scale*.67;
      parts.push({x,z,ground,ox:d.x+Math.cos(spin)*.12,oz:d.z+Math.sin(spin)*.12,
        oy:heightAt(d.x,d.z)+(.6+(big?.52:0)),delay:i*.027,bounce:.17+i*.038,age:airborne?0:1.4,
        scale,rot:spin,arrived:!airborne,lane:Math.sin(spin)*.72,arch:.9+(i%3)*.17,
        tint:[0xdab17e,0xbfa888,0x825340,0x64757a,0xabb6b1][i%5],duration:.54+i*.046});
    }
    return {parts,visible:d.visible!==false};
  }
  function spawned(d){newIds.add(d.id);cache.set(d.id,make(d,true));}
  function sync(drops){
    const alive=new Set();
    for(const d of drops){
      alive.add(d.id);
      const b=cache.get(d.id);if(b)b.visible=d.visible!==false;
      else cache.set(d.id,make(d,newIds.has(d.id)));
    }
    for(const id of cache.keys())if(!alive.has(id)){cache.delete(id);newIds.delete(id);}
  }
  function location(p,out){
    const t=clamp((p.age-p.delay)/.48);
    out.x=p.ox+(p.x-p.ox)*t;out.z=p.oz+(p.z-p.oz)*t;
    const jump=t<1?Math.sin(t*Math.PI)*(.61+p.scale):Math.max(0,1-(p.age-p.delay-.48)/.20)*Math.max(0,Math.sin(Math.min(Math.PI,(p.age-p.delay-.48)*15)))*p.bounce;
    out.y=Math.max(heightAt(out.x,out.z)+p.scale*.67,p.oy+(p.ground-p.oy)*t+jump);
    return out;
  }
  function claim(id){
    const b=cache.get(id);if(!b)return false;
    for(const [i,p] of b.parts.entries()){
      location(p,pos);
      if(flights.length>=SALVAGE_MAX)flights.shift();
      flights.push({...p,sx:pos.x,sy:pos.y,sz:pos.z,age:-i*.034});
    }
    cache.delete(id);newIds.delete(id);total++;return true;
  }
  function update(dt,player){
    dt=clamp(dt,0,.05);let n=0,w=0;glow=Math.max(0,glow-dt);
    scoopPose(tip,player,heightAt);
    const put=(p,where,scale,time,twist=1)=>{
      if(n>=SALVAGE_MAX)return;
      dummy.position.set(where.x,where.y,where.z);
      const airborne=p.age<p.delay+.68||p.sx!==undefined;
      dummy.rotation.set((iRotation(p)+time*4)*twist,p.rot+time*7,p.rot*.41+time*6);
      dummy.scale.set(scale*1.42,scale*(airborne?.56:.48),scale*.88);
      dummy.updateMatrix();
      flakes.setMatrixAt(n,dummy.matrix);flakes.setColorAt(n,c.setHex(p.tint));n++;
    };
    for(const p of flights){
      p.age+=dt;
      const u=p.age/p.duration;
      if(u>=1){glow=.19;continue;}
      suctionAt(pos,p,tip,u);
      put(p,pos,p.scale*(1-clamp(u)*.90),Math.max(0,p.age),.88);
      flights[w++]=p;
    }
    flights.length=w;
    for(const b of cache.values())for(const p of b.parts){
      p.age=Math.min(1.4,p.age+dt);
      if(!p.arrived&&p.age>=p.delay+.48){
        p.arrived=true;
        if(b.visible&&dt>0&&Math.hypot(p.x-player.x,p.z-player.z)<38&&p.scale>.20){clanks++;onClank(p.scale);}
      }
      if(b.visible){location(p,pos);put(p,pos,p.scale,Math.min(Math.max(0,p.age-p.delay),.68));}
    }
    flakes.count=n;flakes.visible=n>0;peak=Math.max(peak,n);
    if(n){flakes.instanceMatrix.needsUpdate=true;flakes.instanceColor.needsUpdate=true;}
    lip.visible=flights.length>0||glow>0;
    if(lip.visible){
      lip.position.set(tip.x,tip.y,tip.z);lip.rotation.y=player.heading+Math.PI/2;
      const k=1+glow*1.2;lip.scale.set(k,k,k);lipMat.opacity=.59+glow*1.2;
    }
  }
  function iRotation(p){return Math.PI+p.rot*.70;}
  function dispose(){scene.remove(flakes,lip);flakes.dispose();geom.dispose();metal.dispose();g2.dispose();lipMat.dispose();}
  return {spawned,sync,claim,update,dispose,stats:()=>({cached:cache.size,inFlight:flights.length,clanks,picked:total,peak,draws:Number(flakes.visible)+Number(lip.visible)})};
}
