// Cosmetic guardrail folds and fragments only. No collision, persistence or loot.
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
  const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  function ribbon(length,dir,rng){
    const p=[],colors=[],index=[],rows=[-.62,-.45,-.27,-.13,.05,.22,.39,.57];
    const rise=[.03,.18,.055,.125,.045,.175,.04,.09],cols=10;
    const phase=rng()*5, bend=rng()*.12+.12;
    for(let col=0;col<=cols;col++){
      const u=col/cols,z=(u-.5)*length,fold=Math.sin(u*6.1+phase),kink=Math.cos(u*15.6+phase);
      for(let row=0;row<rows.length;row++){
        const X=rows[row]+fold*.13+kink*rows[row]*.16;
        const Y=rise[row]+fold*.04+(1-Math.abs(rows[row]))*kink*.057
          +bend*Math.max(0,Math.abs(u-.5)*2-.7)*Math.abs(rows[row]);
        p.push(X*dir,Y,z+fold*rows[row]*.22);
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
  function burst({id,x,z,length=3.8,dir=1}={}){
    if(disposed||id==null||!Number.isFinite(x)||!Number.isFinite(z)||remains.has(id))return false;
    length=clamp(Number.isFinite(length)?length:3.8,.7,30);
    dir=dir<0?-1:1;
    let seed=2166136261;
    for(const c of String(id))seed=Math.imul(seed^c.charCodeAt(0),16777619);
    const rng=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
    if(remains.size>=maxRemains){const oldest=remains.keys().next().value;remove(remains.get(oldest));remains.delete(oldest);}
    const frame=new T.Group();frame.name='rail-crushed:'+id;
    const floor=heightAt(x,z);
    frame.position.set(x+dir*.38,floor+.17,z);
    const panel=new T.Mesh(ribbon(length,dir,rng),metal);
    frame.add(panel);
    for(let zOff=-length*.33;zOff<=length*.35;zOff+=Math.max(1,length*.66)){
      const stump=new T.Mesh(postGeometry,postMaterial);
      stump.position.set(-dir*.43,-.035,zOff);
      stump.rotation.y=dir*(.63+rng()*.52);
      stump.rotation.x=(rng()-.5)*.24;
      frame.add(stump);
    }
    const pitch=Math.atan2(heightAt(x,z+length*.4)-heightAt(x,z-length*.4),length*.8);
    frame.rotation.set(-pitch,0,dir*1.03,'YXZ');
    remains.set(id,{frame,panel,pitch,dir,age:0});root.add(frame);
    const scatter=Math.min(length*.46,2.5);
    const throwOne=(pool,kind)=>{
      const zz=z+(rng()-.5)*scatter*2,xx=x+dir*(.05+rng()*.45);
      const rock=kind===0,spark=kind===1;
      const lifespan=rock?.57+rng()*.94:spark?.21+rng()*.28:.47+rng()*.35;
      const thickness=rock?.045+rng()*.08:spark?.024+rng()*.043:.17+rng()*.22;
      enqueue(pool,{kind,x:xx,y:heightAt(xx,zz)+.49+rng()*.37,z:zz,
        vx:dir*(.55+rng()*(rock?5.2:spark?8:3)),vy:(rock?2.5:spark?2.7:1)*(.25+rng()*1.65),
        vz:(rng()-.5)*(spark?11:6),t:0,life:lifespan,w:thickness,
        len:rock?.095+rng()*.37:spark?.18+rng()*.37:thickness,
        rot:rng()*8,rotV:(rng()-.5)*13,rest:false});
    };
    for(let i=0;i<14;i++)throwOne(steel,0);
    for(let i=0;i<9;i++)throwOne(sparks,1);
    for(let i=0;i<5;i++)throwOne(dust,2);
    update(0);
    return true;
  }
  function update(dt){
    if(disposed||!Number.isFinite(dt)||dt<0)return;
    dt=Math.min(dt,.12);
    for(const r of remains.values()){
      if(r.age>=.28)continue;
      r.age=Math.min(.28,r.age+dt);
      const u=1-r.age/.28;
      r.frame.rotation.z=u===0?0:r.dir*(1.03*u*u*u-.13*Math.sin((1-u)*Math.PI*2)*u);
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
