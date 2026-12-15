import * as T from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';

import {TAU,rng,dressing,trees,heightAt} from './world.js';

export function glbAssets(scene){
  const loader=new GLTFLoader(),batches=[],status={loaded:[],missing:[]};
  const m=new T.Matrix4(),p=new T.Vector3(),q=new T.Quaternion(),s=new T.Vector3(),up=new T.Vector3(0,1,0);
  const allTrees=trees.map(a=>({...a,y:heightAt(a.x,a.z)}));
  for(const d of dressing)d.y=heightAt(d.x,d.z);
  let reset=true,lastX=1e9,lastZ=1e9,lastIR=-1,lastTier=-1;
  function register(mesh,items,mode,maxCount=items.length){
    if(!items.length)return;
    const base=mesh.material;
    const mat=new T.MeshLambertMaterial({map:base.map,color:mode==='road'?0xe2c9ad:mode==='trunk'?0xe8c39a:0xf4d2a1,
      side:base.side,alphaTest:base.transparent?(mode==='card'?.19:.34):0,transparent:false});
    const batch=new T.InstancedMesh(mesh.geometry,mat,Math.min(items.length,maxCount));
    batch.name='借景・'+mesh.name;batch.count=0;batch.frustumCulled=false;
    batches.push({batch,items,mode,dayColor:mat.color.clone(),maxCount});scene.add(batch);reset=true;
  }
  async function read(key){
    try{
      const {scene:model}=await loader.loadAsync(new URL('./assets/'+key+'.glb',import.meta.url).href);
      model.traverse(o=>{
        if(!o.isMesh)return;
        if(key!=='trees')return register(o,dressing.filter(a=>a.name===o.name),'road');
        if(o.name==='UnderstoryShrub'){
          const rand=rng(1871),list=[];
          for(let i=0;i<157;i++){
            const x=(i%2?1:-1)*(4.27+rand()*22),z=rand()*-291;
            list.push({x,z,y:heightAt(x,z)-.01,yaw:rand()*TAU,s:.26+rand()*.59});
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
  function update(state,camera){
    const x=camera.position.x,z=camera.position.z;
    if(!reset&&Math.hypot(lastX-x,lastZ-z)<3&&lastIR===state.thermal&&lastTier===state.tier)return;
    const near=state.tier===2?57:32;
    lastIR=state.thermal;lastX=x;lastZ=z;lastTier=state.tier;reset=false;
    for(const {batch,items,mode,dayColor,maxCount} of batches){
      batch.material.color.copy(dayColor);
      if(state.thermal)batch.material.color.setHex(0x4c7478);
      let count=0;const visible=[];
      for(const item of items){
        const d=(item.x-x)**2+(item.z-z)**2;
        if(mode==='road'?d>157**2:mode==='shrub'?d>52**2:mode==='card'?d>421**2||d<near*near:d>=near*near)continue;
        visible.push({item,d});
      }
      if(visible.length>maxCount)visible.sort((a,b)=>a.d-b.d);
      for(const {item:a} of visible){
        if(count===maxCount)break;
        q.setFromAxisAngle(up,a.yaw);
        if(mode==='road'){
          const f=Math.sin(a.yaw),r=Math.cos(a.yaw);
          const along=(heightAt(a.x+f*1.4,a.z+r*1.4)-heightAt(a.x-f*1.4,a.z-r*1.4))/2.8;
          const across=(heightAt(a.x+r,a.z-f)-heightAt(a.x-r,a.z+f))*.5;
          q.setFromEuler(new T.Euler(-Math.atan(along),a.yaw,Math.atan(across),'YXZ'));
        }
        m.compose(p.set(a.x,a.y-(mode==='road'?.035:0),a.z),q,s.setScalar(a.s));
        batch.setMatrixAt(count++,m);
      }
      batch.count=count;batch.visible=count!==0;batch.instanceMatrix.needsUpdate=true;
    }
  }
  return {ready,update,status};
}

