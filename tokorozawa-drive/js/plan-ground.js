// Survey marks are only a visual overlay. Never register these as roads, bodies
// or destruction targets. The play dataset uses local quarter-metre coordinates.
import * as T from '../vendor/r188/three.module.min.js';

export function planPages(blocks,scale){
  const pages=new Map();
  for(const row of blocks){
    if(row[2]!==1)continue;
    for(let r=3;r<row.length;r++){
      const ring=row[r];
      for(let i=0;i<ring.length;i+=2){
        const x=ring[i]/scale,z=ring[i+1]/scale;
        const dx=ring[(i+2)%ring.length]/scale-x,dz=ring[(i+3)%ring.length]/scale-z;
        const n=Math.ceil(Math.hypot(dx,dz)/10);
        for(let j=0;j<n;j++){
          const a=x+dx*j/n,b=z+dz*j/n;
          const u=Math.floor((a+dx/(2*n))/400),v=Math.floor((b+dz/(2*n))/400);
          const key=u*32+v;
          if(!pages.has(key))pages.set(key,{x:u*400+200,z:v*400+200,lines:[]});
          pages.get(key).lines.push(a,b,x+dx*(j+1)/n,z+dz*(j+1)/n);
        }
      }
    }
  }
  return [...pages.values()];
}

function ribbon(lines,ground,material){
  const vertices=[],indices=[],offsets=[];
  for(let i=0;i<lines.length;i+=4){
    const x=lines[i],z=lines[i+1],u=lines[i+2],v=lines[i+3];
    const len=Math.hypot(u-x,v-z);
    if(len<.01)continue;
    const a=(z-v)/len,b=(u-x)/len,base=vertices.length/3;
    for(const [px,pz] of [[x,z],[u,v]]){
      const y=ground(px,pz)+.135;
      vertices.push(px,y,pz,px,y,pz);
      offsets.push(a,b,-a,-b);
    }
    indices.push(base,base+1,base+2,base+2,base+1,base+3);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute('sideways',new T.Float32BufferAttribute(offsets,2));
  geo.setIndex(indices);geo.computeBoundingSphere();geo.boundingSphere.radius+=2;
  const mesh=new T.Mesh(geo,material);
  mesh.name='plan_boundaries';
  return mesh;
}

export function createPlanGround(scene,town){
  const group=new T.Group();group.name='tokorozawa_plan';scene.add(group);
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    uniforms:{halfWidth:{value:.115},reach:{value:160}},
    vertexShader:`
      attribute vec2 sideways;
      uniform float halfWidth;
      varying float distanceM;
      void main(){
        vec3 p=position;
        p.xz+=sideways*halfWidth;
        vec4 local=modelViewMatrix*vec4(p,1.);
        distanceM=length(local.xyz);
        gl_Position=projectionMatrix*local;
      }`,
    fragmentShader:`
      varying float distanceM;
      uniform float reach;
      void main(){
        float fade=1.-smoothstep(.58*reach,reach,distanceM);
        gl_FragColor=vec4(1.,.62,.105,.93*fade);
        #include <colorspace_fragment>
      }`
  });
  const shown=new Map();
  let pages,active=false;
  function clear(){
    for(const mesh of shown.values())mesh.geometry.dispose();
    shown.clear();group.clear();
  }
  function update(player,rows,scale){
    if(!player||!rows||!town.isReady()||!town.isOuterReady()){
      if(active)clear();
      active=false;return;
    }
    active=true;
    if(!pages)pages=planPages(rows,scale);
    const alt=player.travelMode==='fly'?player.alt:0;
    const reach=Math.min(1220,165+alt*3.6);
    material.uniforms.reach.value=reach;
    material.uniforms.halfWidth.value=Math.min(1.45,.12+alt*.0029);
    let nearest=null,best=Infinity;
    for(const page of pages){
      const d=Math.hypot(Math.max(0,Math.abs(page.x-player.x)-206),Math.max(0,Math.abs(page.z-player.z)-206));
      const mesh=shown.get(page);
      if(mesh){
        if(d>reach+145){mesh.removeFromParent();mesh.geometry.dispose();shown.delete(page);}
        else mesh.visible=d<=reach;
      }else if(d<=reach+55 && d<best){best=d;nearest=page;}
    }
    // Limit buffer uploads when switching from a street camera to a high view.
    if(nearest){
      const mesh=ribbon(nearest.lines,town.getGroundY,material);
      shown.set(nearest,mesh);group.add(mesh);
    }
  }
  return {update,dispose(){clear();group.removeFromParent();material.dispose();pages=null;}};
}
