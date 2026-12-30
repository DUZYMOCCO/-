import * as T from './vendor/three.module.min.js';
import {TAU,rng,heightAt,terrainAt,obstacles,fieldGarage} from './world.js';
import {sites,insideShoulder} from './waste-site.js';

// Read-only terrain sampling. No scene object is registered with the world.
// An independent sequence per pocket keeps the rest stable when one is edited.
export function scatter(site){
  const {stretch}=site;
  const stones=[],grass=[];
  for(const [u,v,radius] of site.pockets){
    const rand=rng(site.seed+Math.round(u*317+v*83));
    function scatterOne(list,count,limit,stone){
      for(let i=0;i<count&&list.length<limit;i++){
        const a=rand()*TAU, d=i===0&&stone?0:Math.sqrt(rand())*radius;
        const [x,z]=stretch.at(u+d*Math.sin(a),v+d*Math.cos(a));
        const r=stone?(i===0?1.22+rand()*.72:.23+rand()*.68):.33+rand()*.48;
        const {road,type}=terrainAt(x,z);
        if(!insideShoulder(site,x,z)||road<5.1+r||type!=='sand')continue;
        if(Math.hypot(x-fieldGarage.x,z-fieldGarage.z)<6+r)continue;
        if(obstacles.some(o=>Math.hypot(x-o.x,z-o.z)<o.r+r+.45))continue;
        if(stones.some(o=>Math.hypot(x-o.x,z-o.z)<(o.r+r)*.7))continue;
        list.push({x,z,r,seed:Math.floor(rand()*1e6)});
      }
    }
    scatterOne(stones,site.rocks,site.limits.rocks,true);
    scatterOne(grass,site.tufts,site.limits.tufts,false);
  }
  const reserve=site.landmark?site.landmark.shape.faces.length/3:0;
  const budget=Math.max(0,site.limits.triangles-reserve);
  stones.length=Math.min(stones.length,Math.floor(budget/61));
  grass.length=Math.min(grass.length,Math.floor((budget-61*stones.length)/14));
  return {stones,grass};
}

// Flat bedding planes, an undercut and a cap. Bury the skirt on the downhill side.
function shale(b,{x,z,r,seed}){
  const rand=rng(seed), y=heightAt(x,z), h=r*(.42+rand()*.44);
  const tilt=.32*rand()-.19, skew=.27*rand()-.11;
  const rim=Array.from({length:7},(_,i)=>{
    const a=(i+rand()*.38)*TAU/7;
    return [Math.cos(a)*r*(1.1+.42*rand()),Math.sin(a)*r*(.62+.33*rand()),rand()*.17];
  });
  let prev;
  for(const [t,k,tint] of [[0,1.04,0],[.38,.87,0x705240],[.46,.98,0x94725b],[.81,.88,0xad8061],[1,.68,0xc9a381]]){
    const ring=rim.map(([dx,dz,w])=>{
      const X=x+dx*k+.18*t*r,Z=z+dz*k+skew*t*r;
      return [X,t?y+(t+w)*h+dx*tilt+dz*skew:Math.min(y, heightAt(X,Z))-.35,Z];
    });
    if(prev)for(let i=0;i<7;i++){
      const j=(i+1)%7;
      b.face(tint,-1,prev[i],ring[i],ring[j],prev[j]);
    }
    prev=ring;
  }
  b.face(0xc1a082,-1,...prev.reverse());
}
function tussock(b,{x,z,r,seed}){
  const rand=rng(seed);
  for(let i=0;i<14;i++){
    const a=rand()*TAU, l=r*(.38+rand()*.74), dx=Math.cos(a)*l, dz=Math.sin(a)*l;
    const X=x+dx*.28,Z=z+dz*.28,y=heightAt(X,Z)-.04,w=r*(.037+rand()*.061);
    const tint=[0xd6b16e,0xbca05a,0x998447,0x836039][i%4];
    const tip=[X+dx*.61+l*.32,y+l*(.46+rand()*.81),Z+dz*.64];
    b.face(tint,-2,[X-w,y,Z+w*.3],[X+w,y,Z-w*.3],tip);
    // Dark roots below the pale, wind-bent tips.
    for(let j=b.c.length-9;j<b.c.length-3;j++)b.c[j]*=.22;
  }
}
function horizon(b,{shape,x,z,yaw,scale,tint}){
  b.at(x,heightAt(x,z)-1,z,yaw,scale*.1);
  for(let i=0;i<shape.faces.length;i+=3){
    const [a,c,d]=shape.faces.slice(i,i+3);
    b.face(tint,-3,shape.points[a],shape.points[c],shape.points[d]);
  }
  b.at();
}

// One static batch sharing the existing cliff program. No per-frame allocation,
// no range swaps, no per-object sort. Limits are enforced before upload.
export const surveys=sites.map(site=>({site,...scatter(site)}));
function build(scene,material,b,{site,stones,grass}){
  const bounds=[];
  const room=n=>b.i.length/3+n<=site.limits.triangles;
  function mark(x,z,r){while(bounds.length<3*b.k.length)bounds.push(x,z,r)}
  if(site.landmark&&room(site.landmark.shape.faces.length/3)){
    horizon(b,site.landmark);
    mark(site.landmark.x,site.landmark.z,0);
  }
  for(const o of stones){
    if(!room(61))break;
    shale(b,o);mark(o.x,o.z,o.r);
  }
  for(const o of grass){
    if(!room(14))break;
    tussock(b,o);mark(o.x,o.z,o.r);
  }
  const mesh=b.mesh(material,'旧鉱索・風食棚');
  mesh.geometry.setAttribute('cliffBounds',new T.Float32BufferAttribute(bounds,3));
  scene.add(mesh);
  mesh.name=site.id+' / '+mesh.name;
  return mesh;
}

export function addWasteArt(scene,material,Batch){
  // Blend silhouettes continuously over the already drawn opaque landscape.
  // One double-sided pass even during the fade. Reuse the field uniforms.
  const {vertexShader,fragmentShader,defines,uniforms}=material;
  const finish=new T.ShaderMaterial({vertexShader,fragmentShader,defines,uniforms,
    transparent:true,side:T.DoubleSide,forceSinglePass:true});
  const meshes=surveys.map(survey=>build(scene,finish,new Batch(),survey));
  return ()=>{
    for(let i=0;i<meshes.length;i++){
      meshes[i].visible=material.uniforms.wasteView.value>0&&material.uniforms.wasteIndex.value===i;
    }
  };
}
