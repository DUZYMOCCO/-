// The hero car / sedan GLB uses +Z for the bonnet. Never modify cached models or parked cars.
export function createCrashView(T,scene,car) {
  const parts=[];
  car.traverse(m=>{
    if(!m.isMesh || !['Blue','Body','Trim','Alloy','HeadLights','Headlights','TailLights','Grey','Plate'].includes(m.material.name))return;
    if(m.name?.startsWith('wheel_') || m.parent?.name?.startsWith('wheel_'))return;
    const pos=m.geometry.attributes.position;
    if(m.material.name==='Grey'&&pos.count!==16)return;
    parts.push({m,pos,base:pos.array.slice(),norm:m.geometry.attributes.normal.array.slice()});
  });
  const plate=new T.Mesh(new T.BoxGeometry(.65,.23,.048),
    new T.MeshStandardMaterial({color:0xd2d5d0,roughness:.46,metalness:.35}));
  plate.name='detached_trim';plate.visible=false;scene.add(plate);
  const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
  const ctx=canvas.getContext('2d'),g=ctx.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,'rgba(255,255,255,.94)');g.addColorStop(.45,'rgba(255,255,255,.62)');
  g.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=g;ctx.fillRect(0,0,64,64);
  const map=new T.CanvasTexture(canvas);
  const smokeMatDark = new T.SpriteMaterial({ map, color: 0x433f3b, transparent: true, depthWrite: false });
  const smokeMatLight = new T.SpriteMaterial({ map, color: 0x77736e, transparent: true, depthWrite: false });
  const smoke = Array.from({ length: 11 }, (_, i) => {
    const puff = new T.Sprite(i % 2 ? smokeMatDark : smokeMatLight);
    puff.visible = false;
    scene.add(puff);
    return puff;
  });
  let serial=-1,age=0,detached=false,sign=1,elapsed=0;
  function deform(d) {
    for(const {m,pos,base,norm} of parts) {
      const geo=m.geometry;
      pos.array.set(base);
      if(d.serial)for(let i=0;i<pos.count;i++) {
        // This GLB shares one interleaved buffer for position and normal.
        const offset=i*(pos.data?.stride??3)+(pos.offset??0);
        const x=base[offset],y=base[offset+1],z=base[offset+2];
        const end=(z>0?d.front:d.rear)*Math.max(0,Math.abs(z)-1.08);
        const side=(x>0?d.left:d.right)*Math.max(0,Math.abs(x)-.43);
        const crease=.5+.5*Math.sin(9*x+7*y+3*z);
        pos.setXYZ(i,x-Math.sign(x)*side*(.36+.29*crease),
          y+end*(.04+.19*crease)+side*.13,z-Math.sign(z)*end*(.41+.15*crease));
        if(m.material.name==='Grey' && detached && z*sign>0)pos.setXYZ(i,0,.46,0);
      }
      pos.needsUpdate=true;
      if(d.serial)geo.computeVertexNormals();
      else {geo.attributes.normal.array.set(norm);geo.attributes.normal.needsUpdate=true;}
      if(m.material.name==='Blue' || m.material.name==='Body') {
        const isBody = m.material.name === 'Body';
        m.material.color.set(isBody ? '#f4f7fb' : '#f1f5f9').multiplyScalar(1-.32*Math.max(d.front,d.rear,d.left,d.right));
        m.material.roughness=d.serial ? .56 : (isBody ? .20 : .18);
      }
    }
    serial=d.serial;
  }
  function update(p,dt,ground) {
    const d=p.damage;
    elapsed+=dt;
    if(!d.serial){detached=false;plate.visible=false;}
    if(!detached&&Math.max(d.front,d.rear)>.57){
      detached=true;age=0;sign=d.front>d.rear?1:-1;
      plate.visible=true;plate.position.copy(car.position);
      plate.rotation.y=p.carYaw;
      plate.position.x+=sign*1.85*Math.sin(p.carYaw);
      plate.position.z+=sign*1.85*Math.cos(p.carYaw);
    }
    if(serial!==d.serial)deform(d);
    car.rotation.set(d.kick*.064,p.carYaw,-d.roll*.073,'YXZ');
    if(plate.visible && age<8){
      age+=dt;
      const v=4*Math.exp(-4*age);
      plate.position.x+=Math.cos(plate.rotation.y)*dt*v;
      plate.position.z-=Math.sin(plate.rotation.y)*dt*v;
      const t=Math.min(age,.53);
      plate.position.y=ground(plate.position.x,plate.position.z)+.048+Math.max(0,.47+2.4*t-6.4*t*t);
      plate.rotation.x=Math.min(1.57,age*5);
      if(age>=8)plate.visible=false;
    }
    for(let i=0;i<smoke.length;i++) {
      const puff=smoke[i],t=(elapsed*.58+i/11)%1;
      puff.visible=car.visible&&d.front>.62;
      if(!puff.visible)continue;
      const a=1.38-t*.85,b=.31*Math.cos(i*9+t*6);
      puff.position.set(p.x+a*Math.sin(p.carYaw)+b*Math.cos(p.carYaw)+t*.75,
        car.position.y+.68+t*3.2,p.z+a*Math.cos(p.carYaw)-b*Math.sin(p.carYaw));
      puff.scale.setScalar(.46+t*1.6);smokeMatDark.opacity=smokeMatLight.opacity=.63*(1-t)*d.front;
    }
  }
  update.warmup = (renderer, camera, rootScene) => {
    if (!renderer?.compile) return;
    const prevPlate = plate.visible;
    const prevSmoke = smoke[0].visible;
    plate.visible = true;
    smoke[0].visible = true;
    try {
      renderer.compile(plate, camera, rootScene);
      renderer.compile(smoke[0], camera, rootScene);
    } finally {
      plate.visible = prevPlate;
      smoke[0].visible = prevSmoke;
    }
  };
  return update;
}
