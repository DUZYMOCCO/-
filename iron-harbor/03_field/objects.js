import * as T from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';

import {sites,insideShoulder} from './waste-site.js';
import {TAU,rng,dressing,trees,heightAt} from './world.js';

export function glbAssets(scene){
  const loader=new GLTFLoader(),batches=[],status={loaded:[],missing:[]};
  const m=new T.Matrix4(),p=new T.Vector3(),q=new T.Quaternion(),s=new T.Vector3(),up=new T.Vector3(0,1,0);
  const allTrees=trees.map(a=>({...a,y:heightAt(a.x,a.z)}));
  const treeView=new T.Frustum(),treePV=new T.Matrix4(),treeBound=new T.Sphere();
  const viewPos=new T.Vector3(),viewQ=new T.Quaternion();
  let viewFov=0,viewAspect=0;
  // These road props never move. Bake their slope alignment once so turns
  // that change the visible subset do not repeat terrain samples.
  const roadPieces=dressing.map(a=>{
    const f=Math.sin(a.yaw),r=Math.cos(a.yaw);
    const along=(heightAt(a.x+f*1.4,a.z+r*1.4)-heightAt(a.x-f*1.4,a.z-r*1.4))/2.8;
    const across=(heightAt(a.x+r,a.z-f)-heightAt(a.x-r,a.z+f))*.5;
    const rotation=new T.Quaternion().setFromEuler(new T.Euler(-Math.atan(along),a.yaw,Math.atan(across),'YXZ'));
    return {...a,y:heightAt(a.x,a.z),rotation};
  });
  let reset=true,lastX=1e9,lastZ=1e9,lastIR=-1,lastTier=-1,lastRailCount=-1;
  function register(mesh,items,mode,maxCount=items.length){
    if(!items.length)return;
    const base=mesh.material;
    const mat=new T.MeshLambertMaterial({map:base.map,color:mode==='road'?0xe2c9ad:mode==='trunk'?0xe8c39a:0xf4d2a1,
      side:base.side,alphaTest:base.transparent?(mode==='card'?.19:.34):0,transparent:false});
    // Keep the salvaged roadside rails in their GLB, draw and distance group.
    // A faded amber band picks out the crown and the far shoulder at the pass.
    if(mesh.name==='PropGuardrail'){
      const {position}=mesh.geometry.attributes;
      const tint=new Float32Array(position.count*3).fill(1);
      for(let i=0;i<position.count;i++){
        const x=position.getX(i),y=position.getY(i);
        if(y<.49||Math.abs(x)>.39)continue;
        tint[i*3]=9;tint[i*3+1]=7;tint[i*3+2]=2;
      }
      mesh.geometry.setAttribute('color',new T.BufferAttribute(tint,3));
      mat.vertexColors=true;
    }
    const batch=new T.InstancedMesh(mesh.geometry,mat,Math.min(items.length,maxCount));
    batch.name='借景・'+mesh.name;batch.count=0;batch.frustumCulled=false;
    const cull=mode==='trunk'||mode==='leaf'||mode==='road';
    if(cull&&!mesh.geometry.boundingSphere)mesh.geometry.computeBoundingSphere();
    const bound=cull?mesh.geometry.boundingSphere.radius+mesh.geometry.boundingSphere.center.length():0;
    batches.push({batch,items,mode,dayColor:mat.color.clone(),maxCount,cull,bound,pick:null});scene.add(batch);reset=true;
  }
  async function read(key){
    try{
      const {scene:model}=await loader.loadAsync(new URL('./assets/'+key+'.glb',import.meta.url).href);
      model.traverse(o=>{
        if(!o.isMesh)return;
        if(key!=='trees')return register(o,roadPieces.filter(a=>a.name===o.name),'road');
        if(o.name==='UnderstoryShrub'){
          const rand=rng(1871),list=[];
          for(let i=0;i<157;i++){
            const x=(i%2?1:-1)*(4.27+rand()*22),z=rand()*-291;
            const yaw=rand()*TAU,s=.26+rand()*.59; // preserve the sequence outside this stretch
            if(!sites.some(site=>insideShoulder(site,x,z)))list.push({x,z,y:heightAt(x,z)-.01,yaw,s});
          }
          return register(o,list,'shrub',36);
        }
        const [species,layer]=o.name.split('_');
        const items=allTrees.filter(a=>a.kind===species);
        register(o,items,layer==='LOD'?'card':layer==='Leaves'?'leaf':'trunk',layer==='LOD'?items.length:10);
      });
      status.loaded.push(key);
    }catch(error){
      status.missing.push([key,String(error)]);console.warn('背景素材の省略',key,error);
    }
  }
  const ready=Promise.all(['wrecks','supplies','trees'].map(read)).then(()=>status);
  function upload(t){
    const {batch,mode,cull,bound,pick}=t;
    let count=0;
    for(const {item:a,flattened} of pick){
      const y=a.y-(mode==='road'?.035:0);
      if(cull){
        treeBound.center.set(a.x,y,a.z);
        const r=bound*a.s;
        // Covers all camera movement admitted by the cached view (3m and
        // <2 degrees); an omitted instance cannot pop in while that view is reused.
        treeBound.radius=r+3.04+.036*(treeBound.center.distanceTo(viewPos)+r+3.04);
        if(!treeView.intersectsSphere(treeBound))continue;
      }
      if(mode==='road')q.copy(a.rotation);
      else q.setFromAxisAngle(up,a.yaw);
      s.setScalar(a.s);
      if(flattened)s.set(a.s*1.08,a.s*.16,a.s*1.06);
      m.compose(p.set(a.x,y,a.z),q,s);
      batch.setMatrixAt(count++,m);
    }
    batch.count=count;batch.visible=count!==0;batch.instanceMatrix.needsUpdate=true;
  }
  function update(state,camera){
    const x=camera.position.x,z=camera.position.z;
    // Keep the original proximity/LOD cadence and nearest-ten choices intact.
    const railCount=(state.crushedRails?.size??0)+(state.crushedProps?.size??0);
    const scan=reset||lastRailCount!==railCount||Math.hypot(lastX-x,lastZ-z)>=3||lastIR!==state.thermal||lastTier!==state.tier;
    const shifted=scan||viewPos.distanceToSquared(camera.position)>=9||Math.abs(viewQ.dot(camera.quaternion))<=.99985
      ||viewFov!==camera.fov||viewAspect!==camera.aspect;
    if(!shifted)return;
    viewPos.copy(camera.position);viewQ.copy(camera.quaternion);
    viewFov=camera.fov;viewAspect=camera.aspect;
    treeView.setFromProjectionMatrix(treePV.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    if(scan){
      const near=state.tier===2?57:32;
      lastX=x;lastZ=z;lastIR=state.thermal;lastTier=state.tier;lastRailCount=railCount;reset=false;
      for(const t of batches){
        const {batch,items,mode,dayColor,maxCount}=t;
        batch.material.color.copy(dayColor);
        if(state.thermal)batch.material.color.setHex(0x4c7478);
        const visible=[];
        for(const item of items){
          if(item.railId&&state.crushedRails?.has(item.railId))continue;
          const flattened=item.propId&&state.crushedProps?.has(item.propId);
          if(flattened&&!item.name?.startsWith('Car'))continue;
          const d=(item.x-x)**2+(item.z-z)**2;
          if(mode==='road'?d>157**2:mode==='shrub'?d>52**2:mode==='card'?d>421**2||d<near*near:d>=near*near)continue;
          visible.push({item,d,flattened});
        }
        if(visible.length>maxCount)visible.sort((a,b)=>a.d-b.d);
        visible.length=Math.min(visible.length,maxCount);
        t.pick=visible;
        upload(t);
      }
    }else{
      for(const t of batches)if(t.cull&&t.pick.length)upload(t);
    }
  }
  return {ready,update,status};
}

