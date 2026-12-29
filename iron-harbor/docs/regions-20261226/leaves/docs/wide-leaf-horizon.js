import * as T from '../03_field/vendor/three.module.min.js';
import {makeTreeProxy} from './ginkgo-tree-proxy.js';

export const WIDE_LEAF_SIDE_METERS=4500;
export function attachWideLeafHorizon(scene,camera,ground,texture,kind){
  const size=WIDE_LEAF_SIDE_METERS, half=size/2, tile=kind==='maple'?9:6.4;
  const inner=new T.Box3().setFromObject(ground);
  if(inner.isEmpty()) throw new Error('Leaf terrain is empty');
  const cx=(inner.min.x+inner.max.x)*.5,cz=kind==='ginkgo'?2290:(inner.min.z+inner.max.z)*.5;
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

export function attachGinkgoWideRoute(host,texture,proxyTexture=null){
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
