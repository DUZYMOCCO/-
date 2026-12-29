import * as T from '../03_field/vendor/three.module.min.js';
import {makeTreeProxy} from './ginkgo-tree-proxy.js';
import {MAPLE_WIDE_LIMIT,SCARLET_MAPLE_DRIVE,roadPoint,terrainHeightAt} from './scarlet-maple-core.js';

export const WIDE_LEAF_SIDE_METERS=4500;
export function attachWideLeafHorizon(scene,camera,ground,texture,kind){
  const size=WIDE_LEAF_SIDE_METERS, half=size/2, tile=kind==='maple'?9:6.4;
  const inner=new T.Box3().setFromObject(ground);
  if(inner.isEmpty()) throw new Error('Leaf terrain is empty');
  const cx=(inner.min.x+inner.max.x)*.5,cz=kind==='ginkgo'?2290:-2200;
  const geo=new T.PlaneGeometry(size,size,20,20);
  geo.rotateX(-Math.PI/2).translate(cx,inner.min.y-.15,cz);
  const pos=geo.attributes.position,uv=geo.attributes.uv,colors=new Float32Array(pos.count*3);
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i);
    uv.setXY(i,x/tile,z/tile);
    const wave=Math.sin(x*.0041+z*.0029)*Math.cos(z*.0037-x*.0019);
    const edge=Math.min(1,Math.max(Math.abs(x-cx),Math.abs(z-cz))/half);
    const tone=(.94+wave*.07)*(1-edge**3*.14);
    colors.set([tone*(kind==='maple'?1.03:1.02),tone*(kind==='maple'?.94:.99),tone*(kind==='maple'?.89:.86)],i*3);
  }
  geo.setAttribute('color',new T.BufferAttribute(colors,3));
  // Keep every triangle as a backstop so there is never a gap around an irregular inner terrain footprint.
  const mat=new T.MeshLambertMaterial({map:texture,vertexColors:true,polygonOffset:true,polygonOffsetFactor:2,polygonOffsetUnits:2});
  const mesh=new T.Mesh(geo,mat);
  mesh.name='Leaf ocean distant cover';
  mesh.renderOrder=-1;
  scene.add(mesh);
  const oldFar=camera.far,oldFog=scene.fog;
  camera.far=Math.max(camera.far,4200);
  camera.updateProjectionMatrix();
  if(oldFog?.isFogExp2)scene.fog=new T.FogExp2(oldFog.color,Math.min(oldFog.density,kind==='maple'?.0022:.0020));
  const box=new T.Box3().setFromObject(mesh),dims=box.getSize(new T.Vector3());
  const stats={width:dims.x,depth:dims.z,triangles:geo.index.count/3,draws:1,innerMinY:inner.min.y,innerMaxY:inner.max.y};
  let disposed=false;
  return {mesh,stats,dispose(){
    if(disposed)return;
    disposed=true;
    scene.remove(mesh);
    geo.dispose();
    mat.dispose();
    camera.far=oldFar;
    camera.updateProjectionMatrix();
    scene.fog=oldFog;
  }};
}

// One spatial partition for actual and baked forms; never leave a procedural
// crown in the foreground just because it was outside the spawn-time view.
export function treeBand(delta) {
  return delta >= -16 && delta <= 56 ? 'detail' : 'proxy';
}

function createTreeBatches(root, scene, capacity) {
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  const parts = [];
  root.traverse(o => {
    if (!o.isMesh || !o.geometry || !o.material) return;
    const batch = new T.InstancedMesh(o.geometry, o.material, capacity);
    batch.count = 0;
    batch.frustumCulled = false;
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(batch);
    parts.push({batch, local:inverse.clone().multiply(o.matrixWorld)});
  });
  const dummy = new T.Object3D(), m = new T.Matrix4();
  return {
    size:parts.length,
    setAt(i,x,y,z,s){
      dummy.position.set(x,y,z);dummy.scale.setScalar(s);dummy.updateMatrix();
      for(const {batch,local} of parts)batch.setMatrixAt(i,m.multiplyMatrices(dummy.matrix,local));
    },
    commit(n){for(const {batch} of parts){batch.count=n;batch.instanceMatrix.needsUpdate=true;}},
    dispose(){for(const {batch} of parts){batch.removeFromParent();batch.dispose();}},
  };
}

function streamedTrees(scene, proxyTexture, getTemplate, trees, hideFallback, {direction=1, y=0, capacity=196, proxyOptions}={}){
  const proxy=makeTreeProxy(proxyTexture,capacity,proxyOptions);
  scene.add(proxy.mesh);
  let detail=null, last=null, nearCount=0;
  function update(t){
    if(!Number.isFinite(t))return;
    const key=Math.floor(t/4);
    if(!detail){
      const root=getTemplate();
      if(root){
        const candidate=createTreeBatches(root,scene,capacity);
        if(candidate.size){detail=candidate;hideFallback();last=null;}
        else candidate.dispose();
      }
    }
    if(key===last)return;
    last=key;
    let pn=0,dn=0;
    // Update outside the foreground, so the LOD does not flip immediately
    // in front of the bumper. Coordinates, proportions and tint are stable.
    const sample=key*4;
    for(const tree of trees(sample)){
      const delta=(tree.t??(tree.z*direction))-sample;
      if(delta < -45 || delta > 570)continue;
      if(detail&&treeBand(delta)==='detail'&&dn<capacity){
        detail.setAt(dn++,tree.x,tree.y??y,tree.z,tree.s);
      }else if(pn<capacity){
        proxy.setAt(pn++,tree.x,tree.z,tree.s,tree.shade,tree.y??y);
      }
    }
    proxy.commit(Math.min(pn,capacity));detail?.commit(Math.min(dn,capacity));nearCount=dn;
  }
  return {update,stats:()=>({detailTrees:nearCount,proxyTrees:proxy.mesh.count,detailDraws:detail?.size??0}),dispose(){detail?.dispose();proxy.dispose();}};
}

export function attachGinkgoWideRoute(host,texture,proxyTexture=null){
  if (!proxyTexture) return attachLegacyGinkgoWideRoute(host,texture);
  const first=1200,last=4400,length=last-first+4;
  const gg=new T.PlaneGeometry(9.2,length);
  gg.rotateX(-Math.PI/2).translate(0,.019,(first+last+4)/2);
  const pp=gg.attributes.position,uv=gg.attributes.uv;
  for(let i=0;i<pp.count;i++)uv.setXY(i,pp.getX(i)/4.65,pp.getZ(i)/4.65);
  const road=new T.Mesh(gg,new T.MeshLambertMaterial({map:texture,color:0xe8dc9d}));
  const src=host.parts, grove=proxyTexture?makeTreeProxy(proxyTexture,76):null;
  if(grove){
    let n=0;
    for(let row=0;row<4;row++)for(let col=-9;col<=9;col++){
      const jitter=Math.sin(col*17.2+row*41.3);
      const x=col*(7.4+row*.4)+jitter*2.2;
      const z=4419+row*24+Math.cos(col*.49+row*.54)*8+jitter*4;
      grove.setAt(n++,x,z,.77+.15*Math.sin(col*2.72+row*4.7),.90+.06*jitter);
    }
    grove.commit(n);
    grove.mesh.visible=false;
    host.scene.add(grove.mesh);
  }
  const apronGeo=new T.CircleGeometry(15,32);
  apronGeo.rotateX(-Math.PI/2).scale(1.46,1,1.09).translate(0,.024,4396);
  const gp=apronGeo.attributes.position,gu=apronGeo.attributes.uv;
  for(let i=0;i<gp.count;i++)gu.setXY(i,gp.getX(i)/4.65,gp.getZ(i)/4.65);
  const apron=new T.Mesh(apronGeo,road.material);
  apron.visible=false;host.scene.add(road,apron);
  const staticTrees=host.trees.filter(t=>t.z<634).map(t=>({x:t.x,z:t.z,s:Math.min(.95,Math.max(.78,(t.crownBase+t.crownHeight)/13.92)),shade:1}));
  const interval=12;
  function trees(z){
    const result=staticTrees.slice(), cell=Math.floor(z/interval);
    for(let k=cell-6;k<=cell+49;k++){
      const zz=k*interval;
      if(zz<640||zz>last-8)continue;
      for(const side of [-1,1]){
        const v=Math.sin(k*34.121+side*6.35);
        result.push({x:side*(7.5+.45*v),z:zz+side*.45,s:.83+v*.035,shade:.99+v*.022});
      }
    }
    return result;
  }
  function getTemplate(){return host.astra?.group?.children.find(o=>o.userData?.astraTree?.slot==='mid');}
  const stream=proxyTexture?streamedTrees(host.scene,proxyTexture,getTemplate,trees,()=>{
    for(const key of ['trunks','branches','fans','nearCores','midCrowns','farCrowns']){
      if(src[key])src[key].visible=false;
    }
    host.astra.group.visible=false;
  }):null;
  // Recover the original entrance if either asset request fails.
  return {
    update(z){
      if(!Number.isFinite(z))return;
      if(grove)grove.mesh.visible=z>4080;
      apron.visible=z>4060;
      if(getTemplate())stream?.update(z);
    },
    stats:()=>({limitZ:last,firstRoadZ:first,proxy:!!proxyTexture,groveTrees:grove?.mesh.visible?grove.mesh.count:0,...stream?.stats()}),
    dispose(){stream?.dispose();grove?.dispose();host.scene.remove(road,apron);apronGeo.dispose();gg.dispose();road.material.dispose();},
  };
}

// Keep a complete low-cost route when the optional baked asset is unavailable.
function attachLegacyGinkgoWideRoute(host,texture){
  const proxyTexture=null;
  const first=1200,last=4400,length=last-first+4;
  const gg=new T.PlaneGeometry(9.2,length);
  gg.rotateX(-Math.PI/2).translate(0,.019,(first+last+4)/2);
  const pp=gg.attributes.position,uv=gg.attributes.uv;
  for(let i=0;i<pp.count;i++)uv.setXY(i,pp.getX(i)/4.65,pp.getZ(i)/4.65);
  const road=new T.Mesh(gg,new T.MeshLambertMaterial({map:texture,color:0xe8dc9d}));
  const capacity=108, interval=12;
  const src=host.parts;
  const trunks=new T.InstancedMesh(src.trunks.geometry,src.trunks.material,capacity);
  const crowns=new T.InstancedMesh(src.midCrowns.geometry,src.midCrowns.material,capacity);
  for(const m of [trunks,crowns]){
    m.count=0;m.frustumCulled=false;m.instanceMatrix.setUsage(T.DynamicDrawUsage);
  }
  const proxy=proxyTexture?makeTreeProxy(proxyTexture,capacity):null;
  const grove=proxyTexture?makeTreeProxy(proxyTexture,76):null;
  if(grove){
    // Rows loosen into a staggered grove at the end, not a second straight corridor.
    let n=0;
    for(let row=0;row<4;row++)for(let col=-9;col<=9;col++){
      const jitter=Math.sin(col*17.2+row*41.3);
      const x=col*(7.4+row*.4)+jitter*2.2;
      const z=4419+row*24+Math.cos(col*.49+row*.54)*8+jitter*4;
      const s=.77+.15*Math.sin(col*2.72+row*4.7);
      grove.setAt(n++,x,z,s,.90+.06*jitter);
    }
    grove.commit(n);
    grove.mesh.visible=false;
    host.scene.add(grove.mesh);
  }
  const apronGeo=new T.CircleGeometry(15,32);
  apronGeo.rotateX(-Math.PI/2).scale(1.46,1,1.09).translate(0,.024,4396);
  const gp=apronGeo.attributes.position,gu=apronGeo.attributes.uv;
  for(let i=0;i<gp.count;i++)gu.setXY(i,gp.getX(i)/4.65,gp.getZ(i)/4.65);
  const apron=new T.Mesh(apronGeo,road.material);
  apron.visible=false;
  host.scene.add(road,apron);
  if(proxy)host.scene.add(proxy.mesh);else host.scene.add(trunks,crowns);
  const dummy=new T.Object3D(),wood=new T.Color(0x6a4e29),gold=new T.Color();
  let previous=null, donors=null;
  const foreground=new T.Group();host.scene.add(foreground);
  function update(z){
    if(!Number.isFinite(z)) return;
    if(grove)grove.mesh.visible=z>4080;
    apron.visible=z>4060;
    const cell=Math.floor(z/interval);
    const template=host.astra?.group?.children.find(o=>o.userData?.astraTree?.slot==='mid');
    if(cell===previous&&(!template||donors))return;
    previous=cell;
    if(template&&!donors){
      donors=Array.from({length:4},()=>template.clone(true));
      foreground.add(...donors);
    }
    if(donors)for(const o of donors)o.visible=false;
    let real=0;
    const nearCell=Math.max(Math.ceil(640/interval),Math.min(cell+1,Math.floor((last-20)/interval)));

    let n=0;
    for(let k=cell-7;k<=cell+45;k++){
      const zz=k*interval;
      if(zz<640||zz>last-8)continue;
      for(const side of [-1,1]){
        const v=Math.sin(k*34.121+side*6.35);
        const x=side*(7.5+.45*v),y=.72*v;
        if(donors&&real<donors.length&&k>=nearCell&&k<=nearCell+1&&Math.abs(zz-z)<38){
          const o=donors[real++];
          o.visible=true;o.position.set(x,0,zz+side*.45);o.rotation.y=v*.25;o.scale.setScalar(.80+v*.04);
          continue;
        }
        if(proxy){proxy.setAt(n++,x,zz+side*.45,.80+v*.04,.98+v*.035);continue;}
        dummy.rotation.set(0,v*.84,0);
        dummy.scale.set(1.3,8+y,1.3);
        dummy.position.set(x,0,zz+side*.45);dummy.updateMatrix();
        trunks.setMatrixAt(n,dummy.matrix);trunks.setColorAt(n,wood);
        dummy.scale.set(2.35+v*.25,8.3+y,2.35+v*.25);
        dummy.position.set(x,4.9,zz+side*.45);dummy.updateMatrix();
        gold.setHex(0xeebb47).multiplyScalar(.88+v*.095);
        crowns.setMatrixAt(n,dummy.matrix);crowns.setColorAt(n++,gold);
      }
    }
    if(proxy){proxy.commit(n);return;}
    for(const m of [trunks,crowns]){
      m.count=n;
      m.instanceMatrix.needsUpdate=true;
      if(m.instanceColor)m.instanceColor.needsUpdate=true;
    }
  }
  return {
    update,
    stats:()=>({limitZ:last,firstRoadZ:first,activeTrees:proxy?.mesh.count??trunks.count,capacity,proxy:!!proxy,proxyTriangles:proxy?proxy.mesh.count*2:0,groveTrees:grove?.mesh.visible?grove.mesh.count:0,detailTrees:donors?.filter(o=>o.visible).length??0,extraDraws:(proxy?2:3)+(grove?.mesh.visible?1:0)+(apron.visible?1:0)+(donors?.filter(o=>o.visible).length??0)*2}),
    dispose(){proxy?.dispose();grove?.dispose();host.scene.remove(road,apron,trunks,crowns,foreground);apronGeo.dispose();foreground.clear();gg.dispose();road.material.dispose();trunks.dispose();crowns.dispose();},
  };
}


export function attachMapleWideRoute(host,texture,proxyTexture){
  const end=MAPLE_WIDE_LIMIT, start=SCARLET_MAPLE_DRIVE.road.length, half=SCARLET_MAPLE_DRIVE.road.halfWidth;
  // Geometry follows the exact same road frame as the car, wheels and wake.
  function strip(t0,t1,step,cols,isRoad){
    const verts=[],uv=[],idx=[];
    const rows=Math.ceil((t1-t0)/step);
    for(let row=0;row<=rows;row++){
      const t=t0+(t1-t0)*row/rows;
      for(const u of cols){
        const [x,y,z]=roadPoint(t,u);
        verts.push(x,isRoad?y+.03:terrainHeightAt(t,u),z);
        uv.push(x/4.65,z/4.65);
      }
    }
    for(let row=0;row<rows;row++)for(let i=0;i<cols.length-1;i++){
      const a=row*cols.length+i,b=a+1,c=a+cols.length,d=c+1;
      idx.push(a,b,c,b,d,c);
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.setIndex(idx);geo.computeVertexNormals();
    const mat=new T.MeshLambertMaterial({map:texture,side:T.DoubleSide,color:isRoad?0xece0da:0xfff8f1,emissive:0x3b1007,emissiveIntensity:.30});
    const mesh=new T.Mesh(geo,mat);host.scene.add(mesh);
    return mesh;
  }
  const road=strip(start,end+6,8,[-half,half],true);
  const shoulder=strip(420,end+44,16,[-72,-36,-18,-9,0,9,18,36,72],false);
  const existing=host.built.trees.map(t=>{
    const [x,,z]=roadPoint(t.t,t.u);
    return {x,z,t:t.t,y:t.groundY,s:.87+(t.height-4.4)*.039,shade:.96+t.shade*.05};
  });
  function trees(t){
    const out=existing.slice(),step=10,cell=Math.floor(t/step);
    for(let i=cell-6;i<cell+59;i++)for(const side of [-1,1]){
      const v=Math.sin(i*27.19+side*5.73), tt=i*step+side*1.9+v*1.5;
      if(tt<240||tt>end+34)continue;
      const u=side*(8.2+v*.8+(tt>end-40?Math.max(0,(tt-end+40)/12):0));
      const [x,,z]=roadPoint(tt,u);
      out.push({x,z,t:tt,y:terrainHeightAt(tt,u),s:.92+v*.066,shade:.97+v*.03});
    }
    return out;
  }
  const template=()=>host.astra?.group?.children.find(o=>o.userData?.astraTree?.slot==='mid');
  // Quiet opening before the red grove; the view doesn't end at a bare mesh edge.
  const grove=proxyTexture?makeTreeProxy(proxyTexture,65,{bottomPad:3/512}):null;
  if(grove){
    let n=0;
    for(let row=0;row<5;row++)for(let col=-6;col<=6;col++){
      const v=Math.sin(row*19.6+col*34.31),t=end+22+row*10+v*3,u=col*(6.2+row*.4)+v*1.3;
      const [x,,z]=roadPoint(t,u);
      // Beyond the last modeled shoulder, plant on the same distant ground plane.
      const y=t<=end+44?terrainHeightAt(t,u):(host.scene.getObjectByName('Leaf ocean distant cover')?.geometry.attributes.position.getY(0)??terrainHeightAt(t,u));
      grove.setAt(n++,x,z,.91+v*.15,.94+v*.04,y);
    }
    grove.commit(n);grove.mesh.visible=false;host.scene.add(grove.mesh);
  }
  const stream=proxyTexture?streamedTrees(host.scene,proxyTexture,template,trees,()=>{
    for(const m of [host.built.trunks,host.built.branches,...Object.values(host.built.canopies)])m.visible=false;
    host.astra.group.visible=false;
  },{direction:-1,proxyOptions:{bottomPad:3/512}}):null;
  return {
    update(t){if(grove)grove.mesh.visible=t>end-300;if(stream&&template())stream.update(t);},
    stats:()=>({limitT:end,firstRoadT:start,groveTrees:grove?.mesh.visible?grove.mesh.count:0,...stream?.stats()}),
    dispose(){stream?.dispose();grove?.dispose();for(const mesh of [road,shoulder]){mesh.removeFromParent();mesh.geometry.dispose();mesh.material.dispose();}},
  };
}
