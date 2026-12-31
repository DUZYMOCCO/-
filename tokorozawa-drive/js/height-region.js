// Reuse the existing indexed meshes and draw calls. Only buckets intersecting
// the changed terrain and normals adjacent to changed vertices are touched.
export function createHeightRegionEditor(geometry, { normals=false, size=120 }={}) {
  const pos=geometry.attributes.position;
  const buckets=new Map();
  const cell=v=>Math.floor(v/size);
  const key=(x,z)=>x+':'+z;
  let minCellX=Infinity,maxCellX=-Infinity,minCellZ=Infinity,maxCellZ=-Infinity;
  for(let i=0;i<pos.count;i++){
    const x=cell(pos.getX(i)),z=cell(pos.getZ(i));
    minCellX=Math.min(x,minCellX);maxCellX=Math.max(x,maxCellX);
    minCellZ=Math.min(z,minCellZ);maxCellZ=Math.max(z,maxCellZ);
    const k=key(x,z);
    if(!buckets.has(k))buckets.set(k,[]);
    buckets.get(k).push(i);
  }
  const index=normals?geometry.index.array:null;
  const counts=index?new Uint32Array(pos.count+1):null;
  let refs;
  if(index){
    for(const i of index)counts[i+1]++;
    for(let i=1;i<counts.length;i++)counts[i]+=counts[i-1];
    const next=counts.slice();
    refs=new Uint32Array(index.length);
    for(let t=0;t<index.length;t+=3)
      for(let j=t;j<t+3;j++)refs[next[index[j]]++]=t;
  }

  const dirty=new Set();
  const edit={
    getY:i=>pos.getY(i),
    setY(i,y){
      const fy=Math.fround(y);
      if(fy===pos.getY(i))return;
      pos.setY(i,fy);
      dirty.add(i);
    }
  };
  function uploadRanges(attr,items){
    let start=-1,last=-1;
    for(const i of [...items].sort((a,b)=>a-b)){
      if(start<0)start=i;
      else if(i>last+13){
        attr.addUpdateRange(start*3,(last-start+1)*3);
        start=i;
      }
      last=i;
    }
    if(start>=0)attr.addUpdateRange(start*3,(last-start+1)*3);
    attr.needsUpdate=true;
  }
  function updateNormals(){
    const normal=geometry.attributes.normal;
    const affected=new Set();
    for(const i of dirty)for(let n=counts[i];n<counts[i+1];n++){
      const t=refs[n];
      affected.add(index[t]);affected.add(index[t+1]);affected.add(index[t+2]);
    }
    for(const i of affected){
      let nx=0,ny=0,nz=0;
      for(let n=counts[i];n<counts[i+1];n++){
        const t=refs[n],a=index[t],b=index[t+1],c=index[t+2];
        const cbx=pos.getX(c)-pos.getX(b),cby=pos.getY(c)-pos.getY(b),cbz=pos.getZ(c)-pos.getZ(b);
        const abx=pos.getX(a)-pos.getX(b),aby=pos.getY(a)-pos.getY(b),abz=pos.getZ(a)-pos.getZ(b);
        nx=Math.fround(nx+(cby*abz-cbz*aby));
        ny=Math.fround(ny+(cbz*abx-cbx*abz));
        nz=Math.fround(nz+(cbx*aby-cby*abx));
      }
      const inv=1/(Math.sqrt(nx*nx+ny*ny+nz*nz)||1);
      normal.setXYZ(i,nx*inv,ny*inv,nz*inv);
    }
    if(affected.size)uploadRanges(normal,affected);
  }
  return function refresh(x0,x1,z0,z1,getY,extra){
    let visited=0;
    for(let z=Math.max(minCellZ,cell(z0));z<=Math.min(maxCellZ,cell(z1));z++)
    for(let x=Math.max(minCellX,cell(x0));x<=Math.min(maxCellX,cell(x1));x++){
      for(const i of buckets.get(key(x,z))||[]){
        const vx=pos.getX(i),vz=pos.getZ(i);
        if(vx<x0||vx>x1||vz<z0||vz>z1)continue;
        visited++;
        edit.setY(i,getY(vx,vz));
      }
    }
    if(visited)extra?.(edit);
    const changed=dirty.size;
    if(changed){
      if(index)updateNormals();
      const sphere=geometry.boundingSphere;
      const box=geometry.boundingBox;
      for(const i of dirty){
        const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
        if(sphere){
          const c=sphere.center;
          sphere.radius=Math.max(sphere.radius,Math.hypot(x-c.x,y-c.y,z-c.z));
        }
        if(box){
          box.min.y=Math.min(box.min.y,y);
          box.max.y=Math.max(box.max.y,y);
        }
      }
      uploadRanges(pos,dirty);
      dirty.clear();
    }
    return {visited,changed};
  };
}
