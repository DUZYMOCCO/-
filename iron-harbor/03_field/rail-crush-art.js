// Cosmetic guardrail folds and fragments only. No collision, persistence or loot.
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export function railImpactProfile({dx,dz,dir=1,speed=7}={}){
  const measured=Number.isFinite(dx)&&Number.isFinite(dz)&&Math.hypot(dx,dz)>.001;
  const side=dir<0?-1:1;
  const norm=measured?Math.abs(dx)/Math.hypot(dx,dz):1;
  const approach=Math.sign(measured?dz:0)||1;
  const energy=clamp((Number.isFinite(speed)?speed:7)/17,.12,1);
  const peel=norm<.71;
  return {peel,side,approach,energy,
    slideX:side*(peel?.24+.47*energy:.34+.42*energy),
    slideZ:peel?approach*(.48+.89*energy):0,
    yaw:peel?-side*approach*(.17+.26*energy):0,
    lean:side*(peel?.42+.16*energy:1.04),
    time:peel?.36+.13*(1-energy):.21+.10*(1-energy),
    debris:energy>.69?3:2};
}
export function createRailCrushArt(T,scene,heightAt){
  const maxRemains=18, remains=new Map(), root=new T.Group();
  root.name='rail-crush-art';scene.add(root);
  const metal=new T.MeshStandardMaterial({vertexColors:true,metalness:.48,roughness:.58,side:T.DoubleSide,flatShading:true});
  const postMaterial=new T.MeshStandardMaterial({color:0x696e69,metalness:.5,roughness:.64});
  const postGeometry=new T.BoxGeometry(.18,.16,.78);
  const unit=new T.BoxGeometry(1,1,1);
  const dustGeometry=new T.IcosahedronGeometry(1,0);
  const dustMaterial=new T.MeshBasicMaterial({color:0xb19c80,transparent:true,opacity:.21,depthWrite:false});
  const steelMaterial=new T.MeshStandardMaterial({color:0xb7b9ae,roughness:.46,metalness:.53,flatShading:true});
  const sparkMaterial=new T.MeshBasicMaterial({color:0xffc15a,toneMapped:false});
  const makePool=(name,geometry,material,max)=>{
    const mesh=new T.InstancedMesh(geometry,material,max);
    mesh.name=name;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled=false;mesh.count=0;mesh.visible=false;root.add(mesh);
    return {mesh,max,items:[]};
  };
  const steel=makePool('rail-steel-fragments',unit,steelMaterial,40);
  const sparks=makePool('rail-sparks',unit,sparkMaterial,26);
  const dust=makePool('rail-dust',dustGeometry,dustMaterial,14);
  const transform=new T.Object3D(),palette=[new T.Color(0xb8bbb4),new T.Color(0x92958e),new T.Color(0x767d76),new T.Color(0xb79a66)];
  let disposed=false;
  function ribbon(length,{side,peel,approach,energy},rng){
    const p=[],colors=[],index=[],rows=[-.62,-.45,-.27,-.13,.05,.22,.39,.57];
    const rise=[.03,.18,.055,.125,.045,.175,.04,.09],cols=10;
    const phase=rng()*5, bend=rng()*.12+.12;
    for(let col=0;col<=cols;col++){
      const u=col/cols,z=(u-.5)*length,fold=Math.sin(u*6.1+phase),kink=Math.cos(u*15.6+phase);
      for(let row=0;row<rows.length;row++){
        // The downstream end curls up and away as the lengthwise contact peels
        // the strip; the crosswise hit leaves a compact, nearly level fold.
        const tail=peel?Math.pow(clamp((u-.5)*approach+.5,0,1),2.4):0;
        const X=rows[row]+fold*.13+kink*rows[row]*.16+tail*(.39+.43*energy);
        const Y=rise[row]+fold*.04+(1-Math.abs(rows[row]))*kink*.057
          +bend*Math.max(0,Math.abs(u-.5)*2-.7)*Math.abs(rows[row])+tail*(.38+.27*energy+rows[row]*.28);
        p.push(X*side,Y,z+fold*rows[row]*.22+tail*approach*.27);
        const color=palette[row===7?3:row===2||row===4?2:row%2?0:1];
        const tint=.90+rng()*.19;
        colors.push(color.r*tint,color.g*tint,color.b*tint);
        if(col>0&&row>0){
          const a=col*rows.length+row,b=a-1,c=b-rows.length,d=c+1;
          index.push(c,b,a,c,a,d);
        }
      }
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.setIndex(index);g.computeVertexNormals();return g;
  }
  function enqueue(pool,item){
    if(pool.items.length>=pool.max)pool.items.shift();
    pool.items.push(item);
  }
  function remove(remnant){root.remove(remnant.frame);remnant.panel.geometry.dispose();}
  function burst({id,x,z,length=3.8,...impact}={}){
    if(disposed||id==null||!Number.isFinite(x)||!Number.isFinite(z)||remains.has(id))return false;
    length=clamp(Number.isFinite(length)?length:3.8,.7,30);
    const profile=railImpactProfile(impact),{side:dir,peel,approach,energy}=profile;
    let seed=2166136261;
    for(const c of String(id))seed=Math.imul(seed^c.charCodeAt(0),16777619);
    const rng=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
    if(remains.size>=maxRemains){const oldest=remains.keys().next().value;remove(remains.get(oldest));remains.delete(oldest);}
    const frame=new T.Group();frame.name='rail-crushed:'+id;
    const floor=heightAt(x,z);
    frame.position.set(x+dir*.09,floor+.62,z);
    const panel=new T.Mesh(ribbon(length,profile,rng),metal);
    frame.add(panel);
    for(let zOff=-length*.33;zOff<=length*.35;zOff+=Math.max(1,length*.66)){
      const stump=new T.Mesh(postGeometry,postMaterial);
      stump.position.set(-dir*.43,-.035,zOff);
      stump.rotation.y=dir*(.63+rng()*.52);
      stump.rotation.x=(rng()-.5)*.24;
      frame.add(stump);
    }
    const pitch=Math.atan2(heightAt(x,z+length*.4)-heightAt(x,z-length*.4),length*.8);
    frame.rotation.set(-pitch,0,profile.lean,'YXZ');
    const landingX=x+profile.slideX,landingZ=z+profile.slideZ;
    const landingY=heightAt(landingX,landingZ)+(peel?.13:.095);
    remains.set(id,{frame,panel,pitch,dir,age:0,profile,x,z,floor,landingY});root.add(frame);
    const scatter=Math.min(length*.46,2.5);
    const throwOne=(pool,kind)=>{
      const zz=z+(rng()-.5)*scatter*2,xx=x+dir*(.05+rng()*.45);
      const heavy=kind===0,spark=kind===1,kick=.45+.88*energy;
      const lifespan=heavy?2.7+rng()*.45:spark?.16+rng()*.19:.42+rng()*.38;
      const thickness=heavy?.105+rng()*.09:spark?.02+rng()*.027:.16+rng()*.17;
      enqueue(pool,{kind,x:xx,y:heightAt(xx,zz)+.47+rng()*.22,z:zz,
        vx:dir*(.35+rng()*(heavy?3.1:spark?6.5:2))*kick,
        vy:(heavy?2.5:spark?2.2:.8)*(.4+rng()*.9)*kick,
        vz:((rng()-.5)*(spark?7:3.6)+(peel?approach*(heavy?3.2:2.2):0))*kick,
        t:0,life:lifespan,w:thickness,
        len:heavy?.36+rng()*.52:spark?.095+rng()*.27:thickness,
        rot:rng()*8,rotV:(rng()-.5)*11,rest:false});
    };
    for(let i=0;i<profile.debris;i++)throwOne(steel,0);
    for(let i=0;i<6+Math.floor(energy*4);i++)throwOne(sparks,1);
    for(let i=0;i<4;i++)throwOne(dust,2);
    update(0);
    return true;
  }
  function update(dt){
    if(disposed||!Number.isFinite(dt)||dt<0)return;
    dt=Math.min(dt,.12);
    for(const r of remains.values()){
      const {profile:p}=r;
      if(r.age>=p.time)continue;
      r.age=Math.min(p.time,r.age+dt);
      const t=r.age/p.time,f=1-Math.pow(1-t,2);
      r.frame.position.set(r.x+r.dir*.09*(1-f)+p.slideX*f,
        r.landingY+(r.floor+.62-r.landingY)*(1-f),r.z+p.slideZ*f);
      r.frame.rotation.z=p.lean*(1-f)-r.dir*.11*Math.sin(t*Math.PI*2)*(1-t);
      r.frame.rotation.y=p.yaw*f;
    }
    for(const {mesh,items} of [steel,sparks,dust]){
      if(!mesh.visible&&!items.length)continue;
      let write=0;
      for(let i=0;i<items.length;i++){
        const o=items[i];o.t+=dt;
        if(o.t>=o.life)continue;
        if(!o.rest){
          o.x+=o.vx*dt;o.z+=o.vz*dt;o.y+=o.vy*dt;
          o.vy-=(o.kind===2?-1.1:9.6)*dt;
          if(o.kind===0){
            const y=heightAt(o.x,o.z)+.045;
            if(o.y<y){
              o.y=y;
              if(o.vy<-1.3){o.vy*=-.18;o.vx*=.42;o.vz*=.42;o.rotV*=.45;}
              else{o.rest=true;o.rotV=0;}
            }
          }
        }
        o.rot+=o.rotV*dt;
        const u=o.t/o.life, fade=1-Math.max(0,(u-.61)/.39);
        transform.position.set(o.x,o.y,o.z);
        if(o.kind===1){
          transform.rotation.set(Math.atan2(o.vz,Math.abs(o.vy)+1),0,Math.atan2(-o.vx,Math.abs(o.vy)+1));
          transform.scale.set(o.w*fade,o.len*fade,o.w*fade);
        }else if(o.kind===2){
          transform.rotation.set(0,o.rot,0);
          const grow=o.w*(1+u*1.8)*Math.sqrt(fade);
          transform.scale.set(grow*1.35,grow*.63,grow);
        }else{
          transform.rotation.set(o.rest?.04:o.rot,o.rot*.7,o.rest?.03:o.rot*.42);
          transform.scale.set(o.len*fade,o.w*.49*fade,o.w*1.3*fade);
        }
        transform.updateMatrix();mesh.setMatrixAt(write,transform.matrix);
        items[write++]=o;
      }
      items.length=write;mesh.count=write;mesh.visible=write>0;mesh.instanceMatrix.needsUpdate=true;
    }
  }
  function dispose(){
    if(disposed)return;
    for(const r of remains.values())remove(r);
    remains.clear();root.removeFromParent();
    for(const pool of [steel,sparks,dust]){pool.items.length=0;pool.mesh.dispose();}
    for(const resource of [unit,dustGeometry,postGeometry,metal,postMaterial,steelMaterial,sparkMaterial,dustMaterial])resource.dispose();
    disposed=true;
  }
  return {burst,update,dispose};
}
