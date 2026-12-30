// Local art pilot. It must not change the road, terrain or festival.
export const STADIUM = Object.freeze({ x:-4274.1, z:-3708.2, radius:320 });
export const inStadiumForest = (x,z) => (x-STADIUM.x)**2+(z-STADIUM.z)**2<STADIUM.radius**2;
export const FOREST_LEAVES_MAX = 22;

export function cedarCards(T, planes, width, from, to) {
  const vertices=[], uv=[], indices=[];
  for(let i=0;i<planes;i++){
    const angle=i*Math.PI/planes, x=Math.cos(angle)*width*.5,z=Math.sin(angle)*width*.5;
    const o=vertices.length/3;
    vertices.push(-x,from,-z,x,from,z,x,to,z,-x,to,-z);
    uv.push(0,0,1,0,1,1,0,1);
    indices.push(o,o+1,o+2,o,o+2,o+3);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  return geo;
}

export function windLeaves(T,parent) {
  const pos=[-.5,0,0, -.31,.24,.025, .32,.16,.05, .51,0,0, .24,-.24,.025, -.24,-.2,.02, 0,0,.105];
  let geometry, material, mesh, last, gust, items=[], timeout=0;
  const transform=new T.Object3D(), color=new T.Color();
  const shades=['#d28a42','#bf6e37','#dfad50','#a96237','#e9bd62'];
  function make() {
    geometry=new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(pos,3));
    geometry.setIndex([0,1,6,1,2,6,2,3,6,3,4,6,4,5,6,5,0,6]);
    material=new T.MeshBasicMaterial({side:T.DoubleSide});
    mesh=new T.InstancedMesh(geometry,material,FOREST_LEAVES_MAX);
    mesh.name='stadium-wind-leaves'; mesh.visible=false; mesh.frustumCulled=false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    for(let i=0;i<FOREST_LEAVES_MAX;i++)mesh.setColorAt(i,color.set(shades[i%shades.length]));
    parent.add(mesh);
  }
  function stop(){items.length=0;last=null;if(mesh)mesh.visible=false;}
  return {
    update(dt,info,findTree,groundY){
      if(!info?.drive || !inStadiumForest(info.x,info.z)){stop();timeout=0;return;}
      const {x,z}=info;
      const delta=last?Math.hypot(x-last.x,z-last.z):0;
      if(delta>12){stop();timeout=0;}
      last={x,z};
      timeout=Math.max(0,timeout-dt);
      if(!items.length&&delta>.03&&timeout===0){
        const tree=findTree(x,z);
        if(tree){
          if(!mesh)make();
          const dx=x-tree.x,dz=z-tree.z, n=Math.hypot(dx,dz)||1;
          const gx=x-dx/n*2.3,gz=z-dz/n*2.3;
          gust={x:gx,z:gz,y:groundY?.(gx,gz)??tree.y,dx:dx/n,dz:dz/n};
          timeout=5.5;
          for(let i=0;i<FOREST_LEAVES_MAX;i++)items.push({age:-i*.026,phase:i*2.39996,lifetime:1.2+(i%9)*.14,size:.074+(i%5)*.011});
        }
      }
      if(!items.length)return;
      let count=0;
      for(const p of items){
        p.age+=dt;
        if(p.age<0||p.age>=p.lifetime)continue;
        const t=p.age, a=p.phase, lift=Math.sin(Math.PI*t/p.lifetime);
        const reach=t*(3.25+.65*Math.sin(a));
        transform.position.set(gust.x+gust.dx*reach+Math.sin(a+t*2)*.75,
          gust.y+.47+lift*(1.18+.28*Math.sin(a))+.25*Math.cos(a+t*4),
          gust.z+gust.dz*reach+Math.cos(a+t)*.65);
        transform.rotation.set(a+t*3, a+t*2, a-t*3.8);
        const near=info.viewPosition ? Math.min(1,Math.max(0,(transform.position.distanceTo(info.viewPosition)-1.35)/1.35)) : 1;
        if(near===0)continue;
        transform.scale.setScalar(p.size*near*Math.min(1, t*10, (p.lifetime-t)*6));
        transform.updateMatrix();mesh.setMatrixAt(count++,transform.matrix);
      }
      mesh.count=count;mesh.visible=count>0;mesh.instanceMatrix.needsUpdate=true;
      if(items.every(p=>p.age>=p.lifetime))items.length=0;
    },
    dispose(){mesh?.removeFromParent();mesh?.dispose();geometry?.dispose();material?.dispose();}
  };
}
