import rows from '../assets/map/shop-streets.js?v=67';
import {shopPlan,shopBodies,shopPoint} from './shop-plan.js?v=67';
import {shopAtlas} from './shop-art.js?v=67';
import {appendShop,shopBatch} from './shop-mesh.js?v=67';
import {attachFacadeInterior} from './facade-interior-shader.js?v=67';

const size=72, cell=x=>Math.floor(x/size), key=(i,j)=>i*1024+j;
const pages=new Map();
for(const row of rows){
  const i=cell(row[0]/100),j=cell(row[1]/100),id=key(i,j);
  if(!pages.has(id))pages.set(id,{x:(i+.5)*size,z:(j+.5)*size,rows:[]});
  pages.get(id).rows.push(row);
}
function around(x,z,r,visit){
  for(let i=cell(x-r);i<=cell(x+r);i++)for(let j=cell(z-r);j<=cell(z+r);j++){
    const id=key(i,j),page=pages.get(id);
    if(page && visit(page,id))return true;
  }
  return false;
}

// Keep generated trees, lamps and rails out of the shop and its approach.
export function inShopApron(x,z){
  return around(x,z,12,page=>page.rows.some(([px,pz,angle,w])=>{
    const a=x-px/100,b=z-pz/100;
    if(Math.abs(a)>12||Math.abs(b)>12)return false;
    const c=Math.cos(angle/10000),s=Math.sin(angle/10000);
    return Math.abs(c*a-s*b)<w/200+2 && Math.abs(s*a+c*b+1.4)<6.8;
  }));
}

const saveKey='tokorozawa-drive.shop-breaks.1';
export function createShopStreets(T,parent,ground,windows,uniforms){
  const active=new Map();
  let damage=new Map();
  try{
    const saved=JSON.parse(localStorage.getItem(saveKey)||'[]');
    damage=new Map(saved.filter(([id,m])=>/^shop_-?\d+_-?\d+$/.test(id)&&Number.isInteger(m)&&m>0&&m<32768));
  }catch{ /* private browsing still retains damage across page eviction */ }
  function save(){
    try{
      if(damage.size)localStorage.setItem(saveKey,JSON.stringify([...damage]));
      else localStorage.removeItem(saveKey);
    }catch{ /* session fallback */ }
  }
  let map,materials,shards,glass,glassPrimed=false;
  function glassMaterial(){
    return glass??=attachFacadeInterior(new T.MeshStandardMaterial({map:windows,roughness:.28}),'commercial',uniforms,true);
  }
  // Force the real main-pass variant, including light/shadow/environment state.
  // Merely linking a program can leave driver work deferred until the first draw.
  function primeGlassForFrame(){
    if(glassPrimed)return null;
    glassPrimed=true;
    const geo=new T.BufferGeometry();
    // A degenerate triangle submits one draw without changing a pixel or
    // allocating a whole storefront/atlas. Same attributes as a real pane.
    geo.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(9),3));
    geo.setAttribute('normal',new T.Float32BufferAttribute([0,0,1,0,0,1,0,0,1],3));
    geo.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,0,1],2));
    geo.setAttribute('paneOrigin',new T.Float32BufferAttribute(new Float32Array(12),4));
    geo.setIndex([0,1,2]);
    const mesh=new T.Mesh(geo,glassMaterial());
    mesh.name='shop_glass_startup_probe';
    mesh.frustumCulled=false;
    mesh.receiveShadow=true;
    parent.add(mesh);
    return ()=>{parent.remove(mesh);geo.dispose();};
  }
  const rubble=[];
  function init(){
    if(materials)return;
    map=shopAtlas(T);
    materials={
      solid:new T.MeshLambertMaterial({map,vertexColors:true}),
      glass:glassMaterial()
    };
    materials.solid.onBeforeCompile=shader=>{
      shader.uniforms.uShopLight=uniforms.uInteriorLight;
      shader.vertexShader='attribute float glow; varying float vGlow;\n'+shader.vertexShader
        .replace('#include <begin_vertex>','#include <begin_vertex>\nvGlow = glow;');
      shader.fragmentShader='uniform float uShopLight; varying float vGlow;\n'+shader.fragmentShader
        .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow * uShopLight * 0.92;');
    };
  }
  function clear(page){
    for(const m of page.meshes){parent.remove(m);m.geometry.dispose();}
    page.meshes.length=0;
  }
  function build(page,far){
    init();
    clear(page);
    const batch=shopBatch();
    for(const lot of page.lots){
      const base=Math.max(...[-.48,0,.48].map(u=>{
        const p=shopPoint(lot,u*lot.w,0);
        return ground(p.x,p.z);
      }));
      appendShop(T,batch,lot,base+.055,damage.get(lot.id)||0,far);
    }
    for(const [kind,b] of Object.entries(batch)){
      if(!b.indices.length)continue;
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(b.positions,3));
      geo.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2));
      if(b.origin.length)geo.setAttribute('paneOrigin',new T.Float32BufferAttribute(b.origin,4));
      else {
        geo.setAttribute('color',new T.Float32BufferAttribute(b.colors,3));
        geo.setAttribute('glow',new T.Float32BufferAttribute(b.glow,1));
      }
      geo.setIndex(b.indices);
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
      const mesh=new T.Mesh(geo,materials[kind]);
      mesh.name='shop_'+kind+(far?'_far':'_near');
      mesh.receiveShadow=true;
      page.meshes.push(mesh);
      parent.add(mesh);
    }
    page.far=far;page.dirty=false;
  }
  function impact(lot,p,body){
    damage.set(lot.id,(damage.get(lot.id)||0)|p.bit);
    save();
    const page=active.get(key(cell(lot.x),cell(lot.z)));
    if(page)page.dirty=true;
    if(!shards){
      shards=new T.InstancedMesh(new T.TetrahedronGeometry(1),new T.MeshLambertMaterial(),8);
      shards.frustumCulled=false;shards.name='shop_fragments';
      parent.add(shards);
    }
    const glass=p.kind==='glass';
    for(let i=0;i<4;i++){
      if(rubble.length===8)rubble.shift();
      rubble.push({x:body.x,z:body.z,y:ground(body.x,body.z)+.9+.22*i,t:0,i,glass});
    }
  }
  const transform=new T.Object3D(),color=new T.Color();
  function animate(dt){
    if(!shards)return;
    let count=0;
    for(let i=rubble.length-1;i>=0;i--){
      const b=rubble[i],t=b.t+=dt;
      if(t>.64){rubble.splice(i,1);continue;}
      const angle=b.i*2.4;
      transform.position.set(b.x+Math.cos(angle)*t*2,b.y+1.3*t-5*t*t,b.z+Math.sin(angle)*t*2);
      transform.rotation.set(angle+t*6,t*9,angle);
      transform.scale.set(.12,b.glass?.018:.09,.07).multiplyScalar(Math.min(1,(.64-t)*8));
      transform.updateMatrix();
      shards.setMatrixAt(count,transform.matrix);
      shards.setColorAt(count++,color.set(b.glass?'#bfe9ec':'#b2a08b'));
    }
    shards.count=count;shards.visible=count>0;
    if(count){shards.instanceMatrix.needsUpdate=true;shards.instanceColor.needsUpdate=true;}
  }
  let lastX=Infinity,lastZ=Infinity;
  function update(dt,x,z){
    animate(dt);
    const scan=Math.hypot(lastX-x,lastZ-z)>6;
    if(scan){
      lastX=x;lastZ=z;
      around(x,z,300,(data,id)=>{
        if(!active.has(id)&&Math.hypot(data.x-x,data.z-z)<275)
          active.set(id,{...data,lots:data.rows.map(shopPlan),meshes:[],dirty:true});
      });
    }
    for(const [id,page] of active){
      if(!scan&&!page.dirty)continue;
      const dist=Math.hypot(page.x-x,page.z-z);
      if(dist>310){clear(page);active.delete(id);continue;}
      const far=dist>(page.far===false?140:120);
      if(page.dirty||page.far!==far)build(page,far);
    }
  }
  function bodies(x,z,out){
    around(x,z,18,(data,id)=>{
      const page=active.get(id);
      if(!page)return;
      for(const lot of page.lots){
        if(Math.abs(lot.x-x)>18||Math.abs(lot.z-z)>18)continue;
        lot.bodies??=shopBodies(lot,damage.get(lot.id)||0,impact);
        for(const body of lot.bodies)if(!body.broken)out.push(body);
      }
    });
  }
  return {
    bodies,update,primeGlassForFrame,
    stats:()=>({pages:active.size,meshes:[...active.values()].reduce((n,p)=>n+p.meshes.length,0),damage:[...damage]}),
    get damaged(){return damage.size>0;},
    refresh(key,gx,gz){
      for(const p of active.values())
        if(Math.abs(p.x-gx*1000-500)<600 && Math.abs(p.z-gz*1000-500)<600)p.dirty=true;
    },
    restore(){
      damage.clear();save();rubble.length=0;
      for(const page of active.values()){
        page.dirty=true;
        for(const lot of page.lots)lot.bodies=null;
      }
    },
    dispose(){
      for(const page of active.values())clear(page);
      active.clear();
      if(shards){parent.remove(shards);shards.dispose();shards.geometry.dispose();shards.material.dispose();}
      map?.dispose();
      materials?.solid.dispose();glass?.dispose();
    }
  };
}
