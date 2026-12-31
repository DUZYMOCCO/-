// Local mesh refinement at the boundary of the 1 km and 4 km ortho grids.
import {guardPoint,guardAxis,UNDERPASS_BRIDGES,shinGuardRoadCoordinates} from './railway-grade.js?v=67';

// Keep existing coarse faces and UVs elsewhere. The outer ring fans into each
// subdivided edge, so it never leaves a T-junction when terrain is refitted.
export function refineGuardTerrain(T,geo,spacing){
  const width=geo.parameters.widthSegments, stride=width+1;
  const positions=Array.from(geo.attributes.position.array),uv=Array.from(geo.attributes.uv.array);
  const indices=[],cells=new Set(),cache=new Map(),n=spacing/1.25;
  for(let j=0;j<width;j++)for(let i=0;i<width;i++){
    const x=spacing*(i+.5-width/2),z=spacing*(j+.5-width/2);
    if(x< -710||x> -250||z< -300||z> -34||spacing===20&&x> -500)continue;
    const {along,across}=shinGuardRoadCoordinates(x,z);
    if(along>=-210-spacing && along<=199+spacing && Math.abs(across)<16+spacing*.74)
      cells.add(j*stride+i);
  }
  function vertex(i,j){
    if(i%n===0&&j%n===0)return j/n*stride+i/n;
    const id=j*(width*n+1)+i;
    if(!cache.has(id)){
      const u=i/(width*n),v=j/(width*n);
      cache.set(id,positions.length/3);
      positions.push((i-width*n/2)*1.25,0,(j-width*n/2)*1.25);
      uv.push(u,1-v);
    }
    return cache.get(id);
  }
  for(let j=0;j<width;j++)for(let i=0;i<width;i++){
    const k=j*stride+i,x=i*n,z=j*n;
    if(cells.has(k)){
      for(let a=x;a<x+n;a++)for(let b=z;b<z+n;b++){
        const p=vertex(a,b),q=vertex(a,b+1),r=vertex(a+1,b+1),s=vertex(a+1,b);
        indices.push(p,q,s,q,r,s);
      }
    }else if(cells.has(k-1)||cells.has(k+1)||cells.has(k-stride)||cells.has(k+stride)){
      const center=vertex(x+n/2,z+n/2);
      for(const [a,b,dx,dz,neighbor] of [[x,z,0,1,k-1],[x,z+n,1,0,k+stride],
        [x+n,z+n,0,-1,k+1],[x+n,z,-1,0,k-stride]]){
        const step=cells.has(neighbor)?1:n;
        for(let m=0;m<n;m+=step)
          indices.push(center,vertex(a+m*dx,b+m*dz),vertex(a+(m+step)*dx,b+(m+step)*dz));
      }
    }else indices.push(k,k+stride,k+1,k+stride,k+stride+1,k+1);
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.deleteAttribute('normal');
  geo.setIndex(indices);
}

// Both layers contain the arterial. Keep the source navigation segments but
// draw the recessed section only once, including the actual bends at its ends.
export function isGuardArterial(x,z,u,v,width){
  if(width<7||width>8.1)return false;
  const a=shinGuardRoadCoordinates(x,z),b=shinGuardRoadCoordinates(u,v);
  return Math.min(a.along,b.along)>-209 && Math.max(a.along,b.along)<197 &&
    Math.max(Math.abs(a.across),Math.abs(b.across))<3;
}

export function appendGuardRoad(buckets,ground,quad){
  const {asphalt,walk,paint,gutter}=buckets;
  const point=(s,d,dy)=>{
    const [x,z]=guardPoint(s,d);
    return [x,ground(x,z)+dy,z];
  };
  // Reuse the existing asphalt, sidewalk, line and drain batches.
  const edges=[-3.95,-2,-.55,0,.55,2,3.95];
  for(let s=-208;s<197;s++){
    const strip=(bucket,d0,d1,y0,y1=y0,n=[0,1,0])=>{
      quad(bucket,point(s,d0,y0),point(s,d1,y1),point(s+1,d1,y1),point(s+1,d0,y0),
        0,s/12,Math.hypot(d1-d0,y1-y0)/12,(s+1)/12,n);
    };
    for(let k=1;k<edges.length;k++)strip(asphalt,edges[k-1],edges[k],.021);
    if((s+210)%6<3)strip(paint,-.075,.075,.036);
    for(const side of [-1,1]){
      strip(paint,3.58*side,3.69*side,.038);
      strip(gutter,3.77*side,3.95*side,.032);
      const curb=3.95*side;
      const [x,z]=guardPoint(s,0),[u,v]=guardPoint(s+1,0);
      strip(walk,curb,curb,-.16,.172,[(v-z)*side,0,(x-u)*side]);
      strip(walk,curb,5.35*side,.172);
      strip(walk,5.35*side,5.35*side,.172,-.36,[(z-v)*side,0,(u-x)*side]);
    }
  }
}

// A side road on the upper level must not paint its markings down the cut.
export function inGuardCut(x,z){
  const {along,across}=shinGuardRoadCoordinates(x,z);
  return along>=-156&&along<=148&&Math.abs(across-guardAxis(along))<5.55;
}

// Lot 1409 runs across the trench on the original map. Preserve the building
// on the bank, clipping its footprint before both pad and collider generation.
export function clipGuardLot(points){
  const result=[];
  const depth=p=>shinGuardRoadCoordinates(...p).across-7.6;
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length],da=depth(a),db=depth(b);
    if(da>=0)result.push(a);
    if((da>=0)!==(db>=0))result.push(a.map((x,k)=>x+(b[k]-x)*da/(da-db)));
  }
  return result;
}

// Bake the deck's broad occlusion and wall contact into static vertex colors.
// Deliberately independent of the camera and of the sun shadow map extent.
export function shadeGuard(T,mesh){
  const b=UNDERPASS_BRIDGES[0],p=mesh.geometry.attributes.position;
  const color=new Uint8Array(p.count*3).fill(255);
  const c=Math.cos(b.railYaw),s=Math.sin(b.railYaw);
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i);
    if(Math.abs(x-b.x)>175||Math.abs(z-b.z)>85)continue;
    const {along,across}=shinGuardRoadCoordinates(x,z);
    const d=Math.abs(across-guardAxis(along));
    if(d>5.6||Math.abs(along)>155)continue;
    const edge=Math.abs((x-b.x)*c-(z-b.z)*s);
    const shade=.64*Math.min(1,Math.max(0,(6.1-edge)/2.8));
    const contact=.32*Math.max(0,Math.min(1,(d-3.5)/1.65));
    const brightness=255*(1-shade)*(1-contact);
    color[i*3]=brightness*.98;color[i*3+1]=brightness;color[i*3+2]=Math.min(255,brightness*(1+shade*.17));
  }
  mesh.geometry.setAttribute('color',new T.Uint8BufferAttribute(color,3,true));
  mesh.material.vertexColors=true;
}
