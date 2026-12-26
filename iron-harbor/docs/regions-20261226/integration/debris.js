// Cosmetic debris for fictional mechanical creatures. One pooled draw while active.
export const CAP=28;
export const LIFETIME=1.45;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function seeded(key){
  let h=2166136261;
  for(const c of key) h=Math.imul(h^c.charCodeAt(0),16777619);
  return ()=>((h=(Math.imul(h,1664525)+1013904223)>>>0)/4294967296);
}
export function createDebris(T,scene,heightAt){
  // Broken armor offcuts: the notched profile reads as torn metal, not pebbles.
  const plate=new T.Shape();
  plate.moveTo(-.96,-.62);
  for(const [x,y] of [[.12,-.76],[.88,-.54],[1,.12],[.43,.21],[.58,.56],[-.67,.70],[-1,.27]])plate.lineTo(x,y);
  plate.closePath();
  const geometry=new T.ExtrudeGeometry(plate,{depth:.36,bevelEnabled:true,bevelThickness:.045,bevelSize:.05,bevelSegments:1});
  geometry.rotateX(-Math.PI/2);geometry.center();
  const material=new T.MeshStandardMaterial({roughness:.63,metalness:.33,emissive:0x221908,emissiveIntensity:.28});
  const mesh=new T.InstancedMesh(geometry,material,CAP);
  mesh.name='Shell fragments';mesh.count=0;mesh.visible=false;mesh.frustumCulled=false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(mesh);
  const color=new T.Color(),part=new T.Object3D(),pool=[],flat=new T.Quaternion(),up=new T.Vector3(0,1,0);
  let bursts=0,peak=0;
  function burst(enemy,dx,dz,crush=false){
    if(enemy.size!=='small')return false;
    const next=seeded(enemy.id+':'+bursts++);
    const d=Math.hypot(dx,dz);
    const ux=d>.01?dx/d:0,uz=d>.01?dz/d:-1;
    const palette=enemy.kind==='skipper'?[0x79806d,0x3f4f51,0xaeb3a4]:[0x61716c,0x8b6150,0xa6ae9b];
    for(let i=0;i<14;i++){
      if(pool.length===CAP)pool.shift();
      const phase=(i/14+next()*.055)*Math.PI*2;
      const spread=3+next()*5;
      const spark=i>=9;
      const p={
        x:enemy.x+.3*Math.cos(phase),y:heightAt(enemy.x,enemy.z)+(crush?.34:.70)+(enemy.lift||0),z:enemy.z+.3*Math.sin(phase),
        vx:ux*(crush?5.5:3.3)+Math.cos(phase)*spread,vz:uz*(crush?5.5:3.3)+Math.sin(phase)*spread,vy:(2.6+next()*5.9)*(crush?.63:1),
        rx:next()*6.28,ry:next()*6.28,rz:next()*6.28,
        spin:3+next()*9, age:0,life:spark?.38+next()*.20:.97+next()*(LIFETIME-.97),
        radius:spark?.055+next()*.035:.22+next()*.20, spark,
        tint:spark?(i%2?0xffbd67:0xffe8bf):palette[i%palette.length]
      };
      pool.push(p);
    }
    peak=Math.max(peak,pool.length);return true;
  }
  function update(dt){
    if(!pool.length){mesh.count=0;mesh.visible=false;return;}
    dt=clamp(dt,0,.17);
    let n=0;
    for(let i=0;i<pool.length;i++){
      const p=pool[i];p.age+=dt;if(p.age>=p.life)continue;
      p.x+=p.vx*dt;p.z+=p.vz*dt;p.vy-=20*dt;p.y+=p.vy*dt;
      const remaining=clamp((p.life-p.age)/.31,0,1);
      const r=p.radius*Math.sqrt(remaining);
      const floor=heightAt(p.x,p.z)+r*.35;
      if(p.y<floor){p.y=floor;p.vy=p.vy<-.9?-p.vy*.33:0;p.vx*=.63;p.vz*=.63;}
      part.position.set(p.x,p.y,p.z);
      const tumble=clamp((p.y-floor)/.53,0,1);
      const yaw=p.ry-p.age*p.spin*.62;
      part.rotation.set(p.rx+p.age*p.spin,yaw,p.rz+p.age*p.spin*.38);
      if(tumble<1)part.quaternion.slerp(flat.setFromAxisAngle(up,yaw),1-tumble);
      part.scale.set(r*(p.spark?2.4:1.25),r*.88,r*(p.spark?.64:1.02));
      part.updateMatrix();
      mesh.setMatrixAt(n,part.matrix);
      mesh.setColorAt(n,color.setHex(p.tint));
      pool[n++]=p;
    }
    pool.length=n;mesh.visible=n>0;mesh.count=n;
    if(n){mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;}
  }
  function dispose(){scene.remove(mesh);mesh.dispose();geometry.dispose();material.dispose();}
  return {burst,update,dispose,stats:()=>({active:pool.length,draws:Number(mesh.visible),peak,bursts})};
}
