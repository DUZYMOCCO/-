// The encounter module remains the authority for cargo and pickup distance.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const TAU=Math.PI*2;
export const SALVAGE_MAX=72;
export const MAX_VACUUM_SECONDS=1.12;
export function scoopPose(dst,{x,z,heading},heightAt){
  // Behind the cab and above the rear rail, rather than inside the front wheel.
  dst.rx=Math.cos(heading);dst.rz=Math.sin(heading);
  dst.x=x+dst.rx*.37-dst.rz*2.04;
  dst.z=z+dst.rz*.37+dst.rx*2.04;
  dst.y=heightAt(x,z)+2.13;
  return dst;
}
export function suctionAt(out,p,tip,u){
  u=clamp(u);
  // Close the final arc into the moving scoop with zero relative end speed.
  // Peak arc, end time and the pickup simulation are unchanged.
  const finish=clamp((u-.64)/.36);
  u+=.36*finish*finish*(1-finish);
  const t=u*u*(1.46-.46*u);
  const side=Math.sin(u*Math.PI)*p.lane;
  const dx=tip.x-p.sx,dz=tip.z-p.sz,d=Math.hypot(dx,dz)||1;
  // Stay outside the cab, then curl into its cargo bed. Do not extrapolate a stale car pose.
  const loop=Math.sin(Math.PI*u);
  const sweep=(p.sweep??0)*loop;
  out.x=p.sx+dx*t-dz/d*side+(tip.rx??0)*sweep;
  out.z=p.sz+dz*t+dx/d*side+(tip.rz??0)*sweep;
  out.y=p.sy+(tip.y-p.sy)*t+loop*p.arch;
  return out;
}
function salt(s){let n=17;for(const c of s)n=Math.imul(31,n)+c.charCodeAt(0)|0;return n;}
export function createSalvage(T,scene,heightAt,isBlocked=()=>false,onClank=()=>{}){
  // Seven-tooth salvaged drive rings with a real open hub. One geometry, one draw.
  const profile=new T.Shape(),hole=new T.Path();
  for(let j=0;j<28;j++){
    const a=TAU*j/28,r=j%4===1||j%4===2?1:.76;
    profile[j?'lineTo':'moveTo'](Math.cos(a)*r,Math.sin(a)*r);
  }
  profile.closePath();
  hole.absarc(0,0,.39,0,TAU,true);profile.holes.push(hole);
  const geom=new T.ExtrudeGeometry(profile,{depth:.36,bevelEnabled:false,curveSegments:5});
  geom.rotateX(-Math.PI/2);geom.center();
  const metal=new T.MeshStandardMaterial({color:0xffffff,roughness:.41,metalness:.31,emissive:0x4c789b,emissiveIntensity:.61});
  const flakes=new T.InstancedMesh(geom,metal,SALVAGE_MAX);
  flakes.name='Cargo fragments';flakes.count=0;flakes.visible=false;flakes.frustumCulled=false;
  flakes.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const g2=new T.TorusGeometry(.26,.041,4,16);
  const lipMat=new T.MeshBasicMaterial({color:0xffcc84,transparent:true,opacity:.8,depthWrite:false});
  const lip=new T.Mesh(g2,lipMat);lip.visible=false;scene.add(flakes,lip);
  const cache=new Map(),flights=[],newIds=new Set(),dummy=new T.Object3D(),c=new T.Color(),tip={};
  const pos={};let total=0,glow=0,peak=0,clanks=0;
  const toss=.28,settle=.14;
  function make(d,airborne){
    const seed=salt(d.id),parts=[];
    const big=Object.values(d.materials??{}).reduce((a,b)=>a+b,0)>=4;
    const n=big?8:5;
    // A visible steel sliver among the pieces: reserve the lead ring for
    // shell when this drop contains it. Visual detail, not a new reward unit.
    const stripIndex=d.materials?.scrap>0?(d.materials?.shell>0?1:0):-1;
    const windingIndex=d.materials?.coil>0?Number(d.materials?.scrap>0)+Number(d.materials?.shell>0):-1;
    for(let i=0;i<n;i++){
      const spin=(i/n)*TAU+(seed%15)/7,rad=i===0?.36:.73+i*.18;
      let x=d.x+Math.cos(spin)*rad,z=d.z+Math.sin(spin)*rad;
      if(isBlocked(x,z,.24)){x=d.x;z=d.z;}
      const scale=i===0?(big?.53:.34):i===1?(big?.36:.23):.14+(i%3)*.035;
      const strip=i===stripIndex,winding=i===windingIndex;
      const ground=heightAt(x,z)+scale*.28;
      parts.push({x,z,ground,ox:d.x+Math.cos(spin)*.12,oz:d.z+Math.sin(spin)*.12,
        oy:heightAt(d.x,d.z)+(.6+(big?.52:0)),delay:i*.018,bounce:.13+i*.035,age:airborne?0:1.4,
        scale,strip,winding,rot:spin,arrived:!airborne,lane:Math.sin(spin)*.45,sweep:2.05+.20*(i%3),arch:2.2+(i%3)*.25,
        tint:strip?0xf4e1b5:winding?0xefa279:[0xffc35b,0xd6f2ff,0xba7445,0x89ccd0,0xffda88][i%5],duration:.41+i*.014});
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
    const t=clamp((p.age-p.delay)/toss);
    out.x=p.ox+(p.x-p.ox)*t;out.z=p.oz+(p.z-p.oz)*t;
    const bounce=clamp((p.age-p.delay-toss)/settle);
    const jump=t<1?4*t*(1-t)*(.74+p.scale):4*bounce*(1-bounce)*p.bounce;
    out.y=Math.max(heightAt(out.x,out.z)+p.scale*.28,p.oy+(p.ground-p.oy)*t+jump);
    return out;
  }
  function claim(id){
    const b=cache.get(id);if(!b)return false;
    for(const [i,p] of b.parts.entries()){
      if(flights.length>=SALVAGE_MAX)flights.shift();
      // Credit is already committed; visual settling must never gate the receipt.
      const lift=Math.max(p.age+i*.024,p.delay+toss+.025+i*.015);
      flights.push({...p,lift,started:false});
    }
    cache.delete(id);newIds.delete(id);total++;return true;
  }
  function clank(p,player,dt){
    if(p.arrived||p.age<p.delay+toss)return;
    p.arrived=true;
    if(dt>0&&Math.hypot(p.x-player.x,p.z-player.z)<38&&p.scale>.20){clanks++;onClank(p.scale);}
  }
  function update(dt,player){
    dt=clamp(dt,0,.17);let n=0,w=0;glow=Math.max(0,glow-dt);
    scoopPose(tip,player,heightAt);
    const put=(p,where,scale,u=0)=>{
      if(n>=SALVAGE_MAX)return;
      dummy.position.set(where.x,where.y,where.z);
      const t=clamp((p.age-p.delay)/(toss+settle));
      const lean=Math.sin(t*Math.PI)*2.75+u*TAU;
      dummy.rotation.set(lean,p.rot+t*2+u*7,lean*.51);
      dummy.scale.set(scale*1.32,scale*1.24,scale*(p.scale>.22?1.32:.91));
      // Stretch the same instanced mesh into a narrow offcut. The shell and
      // incidental chips still share the original ring, pose and instance draw.
      if(p.strip){dummy.scale.x*=2.04;dummy.scale.y*=.56;dummy.scale.z*=.51;}
      // Same mesh and batch; one compact upright winding with a copper tint.
      // Seat it above the ground without raising the final position at the tray.
      if(p.winding){dummy.scale.x*=.84;dummy.scale.y*=3.65;dummy.scale.z*=.83;dummy.position.y+=scale*.39*(1-u);}
      dummy.updateMatrix();
      flakes.setMatrixAt(n,dummy.matrix);flakes.setColorAt(n,c.setHex(p.tint));n++;
    };
    for(const p of flights){
      p.age+=dt;
      clank(p,player,dt);
      const u=(p.age-p.lift)/p.duration;
      if(u>=1){glow=.19;continue;}
      if(u<0){location(p,pos);put(p,pos,p.scale);}
      else {
        if(!p.started){
          const age=p.age;p.age=p.lift;location(p,pos);p.age=age;
          p.sx=pos.x;p.sy=pos.y;p.sz=pos.z;p.started=true;
        }
        suctionAt(pos,p,tip,u);
        pos.y=Math.max(pos.y,heightAt(pos.x,pos.z)+p.scale*.28);
        put(p,pos,p.scale*(1+.19*Math.sin(u*Math.PI)-.92*u**5),u);
      }
      flights[w++]=p;
    }
    flights.length=w;
    for(const b of cache.values())for(const p of b.parts){
      p.age=Math.min(1.4,p.age+dt);
      clank(p,player,b.visible?dt:0);
      if(b.visible){location(p,pos);put(p,pos,p.scale);}
    }
    flakes.count=n;flakes.visible=n>0;peak=Math.max(peak,n);
    if(n){flakes.instanceMatrix.needsUpdate=true;flakes.instanceColor.needsUpdate=true;}
    lip.visible=flights.length>0||glow>0;
    if(lip.visible){
      lip.position.set(tip.x,tip.y,tip.z);lip.rotation.set(-.85,-player.heading,0,'YXZ');
      const k=1+glow*3;lip.scale.set(k,k,k);lipMat.opacity=.55+glow*2.1;
    }
  }
  function dispose(){flights.length=0;cache.clear();newIds.clear();scene.remove(flakes,lip);flakes.dispose();geom.dispose();metal.dispose();g2.dispose();lipMat.dispose();}
  return {spawned,sync,claim,update,dispose,stats:()=>({cached:cache.size,inFlight:flights.length,clanks,picked:total,peak,draws:Number(flakes.visible)+Number(lip.visible)})};
}
