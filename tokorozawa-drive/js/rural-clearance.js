import { world } from './rural-site.js?v=41';

const CELL = 1000;
const BUCKET = 24;
const MAX_CANOPY_MARGIN = 16;

// Include the generated tree belts and the hand-placed groves at cell boundaries.
export function vegetationRoadCells(site) {
  const far = Math.max(155, ...site.groves.map(([,t]) => Math.abs(t)+12),
    ...site.trees.map(([,t]) => Math.abs(t)+6));
  const lo = Math.min(site.first, ...site.groves.map(([s]) => s-7), ...site.trees.map(([s]) => s));
  const hi = Math.max(site.last, ...site.groves.map(([s]) => s+7), ...site.trees.map(([s]) => s));
  const corners = [lo-19,hi+19].flatMap(s => [-far,far].map(t => world(s,t,site)));
  const minX = Math.min(...corners.map(p => p.x)), maxX = Math.max(...corners.map(p => p.x));
  const minZ = Math.min(...corners.map(p => p.z)), maxZ = Math.max(...corners.map(p => p.z));
  const cells = [];
  for(let x=Math.floor(minX/CELL);x<=Math.floor(maxX/CELL);x++){
    for(let z=Math.floor(minZ/CELL);z<=Math.floor(maxZ/CELL);z++)cells.push([x,z]);
  }
  return { cells,minX,maxX,minZ,maxZ };
}

// Only used while building a streamed scenery site, never in its per-frame update.
export function buildVegetationRoadMask(roads, bounds) {
  const bins=new Map();
  for(const {points,width} of roads) {
    const gap=(width||6)*.5+.55;
    for(let i=1;i<points.length;i++){
      const [ax,az]=points[i-1], [bx,bz]=points[i];
      const search=gap+MAX_CANOPY_MARGIN;
      const x0=Math.max(bounds.minX,Math.min(ax,bx)-search), x1=Math.min(bounds.maxX,Math.max(ax,bx)+search);
      const z0=Math.max(bounds.minZ,Math.min(az,bz)-search), z1=Math.min(bounds.maxZ,Math.max(az,bz)+search);
      if(x0>x1||z0>z1)continue;
      const dx=bx-ax,dz=bz-az,lenSq=dx*dx+dz*dz;
      if(!lenSq)continue;
      const segment={ax,az,dx,dz,lenSq,gap};
      for(let x=Math.floor(x0/BUCKET);x<=Math.floor(x1/BUCKET);x++){
        for(let z=Math.floor(z0/BUCKET);z<=Math.floor(z1/BUCKET);z++){
          const key=x+','+z;
          if(!bins.has(key))bins.set(key,[]);
          bins.get(key).push(segment);
        }
      }
    }
  }
  return (x,z,canopy=0)=>{
    const nearby=bins.get(Math.floor(x/BUCKET)+','+Math.floor(z/BUCKET));
    if(!nearby)return false;
    for(const {ax,az,dx,dz,lenSq,gap} of nearby){
      const u=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/lenSq));
      if((x-ax-u*dx)**2+(z-az-u*dz)**2<=(gap+Math.min(MAX_CANOPY_MARGIN,canopy))**2)return true;
    }
    return false;
  };
}

export function farmBlocksTree(site,s,t,size) {
  // farm() roof extends +/-6.65 x +/-3.7; a tree billboard extends .49*size.
  const radius=size*.49;
  return (site.farms||[]).some(([x,z,scale]) => {
    const dx=Math.max(0,Math.abs(s-x)-6.65*scale), dz=Math.max(0,Math.abs(t-z)-3.7*scale);
    return dx*dx+dz*dz<=radius*radius;
  });
}
