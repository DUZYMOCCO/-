import * as T from './vendor/three.module.min.js';
import {TAU,rng,clamp,smooth,xs,zs,heights,zones,heightAt,noise,obstacles,stones,roadDistance} from './world.js';

import {addWasteArt} from './waste-art.js';

const cache=new Map();
const cube=new T.BoxGeometry(1,1,1);
const pole=new T.Vector3(0,1,0);
const color=new T.Color(),m=new T.Matrix4(),rot=new T.Quaternion(),nMat=new T.Matrix3();
const loc=new T.Vector3(),temp=new T.Vector3(),size=new T.Vector3(),euler=new T.Euler();
function cylinder(sides){
  if(!cache.has(sides))cache.set(sides,new T.CylinderGeometry(1,1,1,sides));
  return cache.get(sides);
}
// Immutable transforms are baked into vertex arrays, not retained as thousands of Object3Ds.
export class Batch {
  constructor(){this.p=[];this.n=[];this.c=[];this.k=[];this.i=[];this.base=new T.Matrix4()}
  at(x=0,y=0,z=0,a=0,s=1){
    this.base.makeRotationY(a).scale(size.set(s,s,s)).setPosition(x,y,z);return this;
  }
  add(g,pigment,kind=1){
    m.premultiply(this.base);nMat.getNormalMatrix(m);
    const p=g.attributes.position,n=g.attributes.normal,offset=this.k.length;
    color.set(pigment);
    for(let i=0;i<p.count;i++){
      temp.fromBufferAttribute(p,i).applyMatrix4(m);this.p.push(temp.x,temp.y,temp.z);
      temp.fromBufferAttribute(n,i).applyMatrix3(nMat).normalize();this.n.push(temp.x,temp.y,temp.z);
      this.c.push(color.r,color.g,color.b);this.k.push(kind);
    }
    if(g.index){for(let i=0;i<g.index.count;i++)this.i.push(offset+g.index.array[i])}
    else{for(let i=0;i<p.count;i++)this.i.push(offset+i)}
    return this;
  }
  primitive(g,tint,x,y,z,w,h,d,rx=0,ry=0,rz=0,k=1){
    m.compose(loc.set(x,y,z),rot.setFromEuler(euler.set(rx,ry,rz,'YXZ')),size.set(w,h,d));
    return this.add(g,tint,k);
  }
  box(t,x,y,z,w,h,d,rx=0,ry=0,rz=0,k=1){
    return this.primitive(cube,t,x,y,z,w,h,d,rx,ry,rz,k);
  }
  cyl(t,x,y,z,r,h,sides=10,rx=0,ry=0,rz=0,k=1){
    return this.primitive(cylinder(sides),t,x,y,z,r,h,r,rx,ry,rz,k);
  }
  beam(t,a,b,w,d=w,k=1,sides=0){
    temp.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);const h=temp.length();
    if(h<.0001)return this;
    loc.set((a[0]+b[0])*.5,(a[1]+b[1])*.5,(a[2]+b[2])*.5);
    m.compose(loc,rot.setFromUnitVectors(pole,temp.normalize()),size.set(w,h,d));
    return this.add(sides?cylinder(sides):cube,t,k);
  }
  face(tint,k,...verts){
    const start=this.k.length;
    const p=verts.map(v=>new T.Vector3(...v).applyMatrix4(this.base));
    const n=new T.Vector3().subVectors(p[1],p[0]).cross(new T.Vector3().subVectors(p[2],p[0])).normalize();
    color.set(tint);
    for(const v of p){this.p.push(v.x,v.y,v.z);this.n.push(n.x,n.y,n.z);this.c.push(color.r,color.g,color.b);this.k.push(k)}
    for(let i=1;i<p.length-1;i++)this.i.push(start,start+i,start+i+1);return this;
  }
  mesh(material,name){
    const g=new T.BufferGeometry();
    for(const [key,items,d] of [['position',this.p,3],['normal',this.n,3],['pigment',this.c,3],['surface',this.k,1]])g.setAttribute(key,new T.Float32BufferAttribute(items,d));
    g.setIndex(this.i);g.computeBoundingSphere();
    const o=new T.Mesh(g,material);o.name=name;return o;
  }
}

export function earth(scene,material){
  const nx=xs.length,nz=zs.length;
  const pos=new Float32Array(nx*nz*3),normal=new Float32Array(pos.length),ao=new Float32Array(nx*nz).fill(1);
  // Ambient contact + a short, soft afternoon shadow under each upright surface.
  const lower=(a,v)=>{let i=0;while(i<a.length-1&&a[i]<v)i++;return i};
  for(const o of obstacles){
    if(o.propId)continue; // destructible props cast dynamic shadows
    const b=o.r*1.94+1,dx=.37*o.h,dz=-.23*o.h,p=dx*dx+dz*dz;
    const x0=lower(xs,o.x-b),x1=lower(xs,o.x+b+dx),z0=lower(zs,o.z-b+dz),z1=lower(zs,o.z+b);
    for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){
      const x=xs[i]-o.x,z=zs[j]-o.z,t=clamp((x*dx+z*dz)/p);
      const touch=1-smooth(o.r*.64,b,Math.hypot(x,z));
      const shade=1-smooth(o.r*.72,b*.83,Math.hypot(x-t*dx,z-t*dz));
      ao[j*nx+i]=Math.min(ao[j*nx+i],1-touch*.47-shade*.18);
    }
  }
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    const k=j*nx+i;
    pos[k*3]=xs[i];pos[k*3+1]=heights[k];pos[k*3+2]=zs[j];
    const l=Math.max(0,i-1),r=Math.min(nx-1,i+1),a=Math.max(0,j-1),b=Math.min(nz-1,j+1);
    const dx=(heights[j*nx+r]-heights[j*nx+l])/(xs[r]-xs[l]),dz=(heights[b*nx+i]-heights[a*nx+i])/(zs[b]-zs[a]);
    temp.set(-dx,1,-dz).normalize().toArray(normal,k*3);
    const dx2=heights[j*nx+l]+heights[j*nx+r]-2*heights[k],dz2=heights[a*nx+i]+heights[b*nx+i]-2*heights[k];
    ao[k]*=1-clamp((dx2+dz2)*.058,0,.19);
  }
  const attrs={
    position:new T.BufferAttribute(pos,3),normal:new T.BufferAttribute(normal,3),
    zone:new T.BufferAttribute(zones,4),ao:new T.BufferAttribute(ao,1)
  };
  const chunks=[];
  const xBands=[0,71,126,202,257,nx-1],zBands=[0,79,128,182,237,294,nz-1];
  for(let b=1;b<zBands.length;b++)for(let a=1;a<xBands.length;a++){
    const x0=xBands[a-1],x1=xBands[a],z0=zBands[b-1],z1=zBands[b];
    const box=new T.Box3();
    for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++)box.expandByPoint(temp.fromArray(pos,3*(j*nx+i)));
    const g=new T.BufferGeometry();for(const key in attrs)g.setAttribute(key,attrs[key]);
    // The coarse mesh preserves every edge vertex: no visible seam against a finer neighbor.
    const indexFor=step=>{
      const ids=[];
      for(let j=z0;j<z1;j+=step)for(let i=x0;i<x1;i+=step){
        const u=Math.min(i+step,x1),v=Math.min(j+step,z1);
        const p=j*nx+i,q=j*nx+u,r=v*nx+i,s=v*nx+u;
        if(step===1){ids.push(p,r,q,r,s,q);continue}
        const mx=(i+u)>>1,mz=(j+v)>>1;
        if(mx===i||mz===j){for(let zz=j;zz<v;zz++)for(let xx=i;xx<u;xx++){const k=zz*nx+xx;ids.push(k,k+nx,k+1,k+nx,k+nx+1,k+1)}continue}
        // Interior cells use two triangles; boundary fan includes the unaffected fine edge.
        if(i!==x0&&u!==x1&&j!==z0&&v!==z1){ids.push(p,r,q,r,s,q);continue}
        const center=mz*nx+mx;const border=[p];
        if(i===x0)for(let k=j+1;k<v;k++)border.push(k*nx+i);border.push(r);
        if(v===z1)for(let k=i+1;k<u;k++)border.push(v*nx+k);border.push(s);
        if(u===x1)for(let k=v-1;k>j;k--)border.push(k*nx+u);border.push(q);
        if(j===z0)for(let k=u-1;k>i;k--)border.push(j*nx+k);
        for(let k=0;k<border.length;k++)ids.push(center,border[k],border[(k+1)%border.length]);
      }
      return new T.Uint32BufferAttribute(ids,1);
    };
    const dense=indexFor(1),sparse=indexFor(3);g.setIndex(dense);
    g.boundingBox=box;g.boundingSphere=box.getBoundingSphere(new T.Sphere());
    const o=new T.Mesh(g,material);o.name='路床 '+a+':'+b;scene.add(o);
    chunks.push({g,o,box,dense,sparse});
  }
  // Each chunk has a static world-space AABB covering both index sets.
  // The default sphere test is loose on the long, flat edge chunks. Reject
  // only boxes wholly outside the current camera, with 5 cm numerical margin.
  const frustum=new T.Frustum(),clip=new T.Matrix4();
  for(const chunk of chunks)chunk.padded=chunk.box.clone().expandByScalar(.05);
  return camera=>{
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for(const {g,o,box,padded,dense,sparse} of chunks){
      o.visible=frustum.intersectsBox(padded);
      const d=box.distanceToPoint(camera.position),next=d>119?sparse:dense;
      if(g.index!==next)g.setIndex(next);
    }
  };
}
export function rock(batch,rand,x,y,z,r,h,colors,sides=7,broad=1,seat=false){
  const seed=rand()*TAU,depth=r*(.65+rand()*.54),lean=(rand()-.5)*r*.5;
  const profile=Array.from({length:sides},()=>.74+rand()*.37);
  const rings=sides>7?[[0,1.07],[.32,.97],[.42,1],[.72,.89],[.85,.87],[.95,.67]]:[[0,1.04],[.66,.86],[.94,.67]];
  let last;
  for(const [t,scale] of rings){
    const pts=profile.map((v,i)=>{
      const a=seed+i*TAU/sides+rand()*.076,s=scale*v;
      const px=x+lean*t+Math.cos(a)*r*broad*s,py=y+h*(t+(rand()-.5)*.11),pz=z+Math.sin(a)*depth*s;
      // On a steep incline the low side of the existing skirt must also
      // meet the ground; do not move the visible crest or collision.
      return [px,seat&&t===0?Math.min(py,heightAt(px,pz)-.36):py,pz];
    });
    if(last)for(let i=0;i<sides;i++){
      const j=(i+1)%sides;
      batch.face(colors[Math.floor(rand()*colors.length)],0,last[i],pts[i],pts[j],last[j]);
    }
    last=pts;
  }
  batch.face(colors[0],0,...last.reverse());
}
export function cliffs(scene,material,backdrop){
  const rand=rng(1492),ochre=[0xc19773,0xb08768,0xd2a37f,0xa7795a,0xb18468,0xac856c];
  const grey=[0x96847c,0xb2998e,0xbda699,0x8e7770];
  const stonesBatch=new Batch(),scenery=new Batch(),limits=[];
  function cliff(x,y,z,r,h,colors,sides,broad=1){
    const start=scenery.k.length;
    rock(scenery,rand,x,y,z,r,h,colors,sides,broad);
    for(let i=start;i<scenery.k.length;i++)limits.push(x,z,r*broad);
  }
  const slate=[0x8b94a6,0x7e879c,0xa1abb9,0x757e93,0x8f9caf,0x8394a9];
  const tint=new T.Color(),cold=new T.Color();
  for(const o of stones)rock(stonesBatch,rand,o.x,heightAt(o.x,o.z)-o.h*.33,o.z,o.r,o.h*1.22,
    rand()>.37?ochre:grey,6,1,o.seed===220);
  // A cut through weathered cliffs, with deep banks and an open gap ahead.
  for(const side of [-1,1])for(let i=0;i<16;i++){
    const z=25-i*9.65+rand()*3.8;
    const x=side*(26.5+rand()*7.1+Math.max(0,-z-72)*.62);
    const r=9.4+rand()*4.7,h=14+rand()*14;
    const y=heightAt(x-side*r*.57,z)-4.6;
    cliff(x,y,z,r,h,ochre,10,.93);
    if(i%3!==0)cliff(x+side*9,y+1.8,z-3,r*1.13,h*1.24,grey,9);
  }
  for(let ring=0;ring<2;ring++){
    const n=ring?82:63;
    for(let j=0;j<n;j++){
      const a=j*TAU/n;let x=(584+ring*185+rand()*71)*Math.cos(a),z=-268+(547+ring*159+rand()*60)*Math.sin(a);
      const h=52+rand()*86+Math.sin(a*11)*27+ring*21;
      const low=smooth(130,328,Math.abs(x));
      if(z<-685&&Math.abs(x)<140)z-=121;
      // One nearer run of the northwest ridge is cool exposed shale.
      // Its warmer rear ridge and the white valley keep their own depth.
      const shale=ring?0:.78*(1-smooth(67,152,Math.hypot(x+376,z+710)));
      const shade=shale>0
        ?ochre.map((hex,i)=>tint.setHex(hex).lerp(cold.setHex(slate[i]),shale).getHex())
        :ring?grey:ochre;
      cliff(x,-21,z,46+rand()*63,h*(.69+.32*low),shade,7,1.33);
    }
  }
  // Long, broken shale mesas in the basin, never placed on the trade roads.
  for(const [x,z,r,h] of [[-197,-219,43,27],[-137,-142,49,33],[122,-133,44,35],[179,-479,35,56],[-198,-496,27,46],[243,-514,41,34],[-422,-587,44,41]]){
    cliff(x,-5,z,r,h,ochre,11,1.2);
  }
  const cliffs=scenery.mesh(backdrop,'谷口の層理・外輪山と卓状地');
  cliffs.geometry.setAttribute('cliffBounds',new T.Float32BufferAttribute(limits,3));
  scene.add(stonesBatch.mesh(material,'路傍の岩'),cliffs);
  return addWasteArt(scene,backdrop,Batch);
}

