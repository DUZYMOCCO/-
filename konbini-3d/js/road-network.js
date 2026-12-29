// Roads use metres, +X = 6 degrees east of true north. Original GSI records are immutable.
// Width is a representative value for the baked width class, not a surveyed curb distance.
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const gridKey=(x,z)=>Math.floor(x/24)*4096+Math.floor(z/24);
const offset=(s,x,z)=>clamp((x-s.x)*s.ux+(z-s.z)*s.uz,0,s.length);
function dist2(s,x,z){
  const t=offset(s,x,z);
  return (s.x+t*s.ux-x)**2+(s.z+t*s.uz-z)**2;
}
export function decodeRoads(rows,scale=10){
  const roads=[];
  for(const [id,row] of rows.entries()){
    const points=[];
    for(let k=2;k<row.length;k+=2){
      const x=row[k]/scale,z=row[k+1]/scale;
      if(scale===10 && ((row[2]===550 && row[3]===186 && k===2) ||
          (row[2]===114 && row[3]===185 && row[6]===745 && k===6)))continue;
      if(!points.length||Math.hypot(x-points.at(-1)[0],z-points.at(-1)[1])>.2)points.push([x,z]);
    }
    // The near bake clamps both vertices of this segment to X=510, leaving
    // a spurious right turn. Interpolate the continuation in the 4 km RdCL
    // (455,15) to (584,5), so the two ribbons meet on their shared bearing.
    if(scale===10 && row[2]===4549 && row[3]===149 && row[4]===5100){
      points.splice(1,points.length-1,[510,15-10*55/129]);
    }
    if(points.length>=2)roads.push({id,points,width:row[0]/scale,cls:row[1]});
  }
  return roads;
}

// Ordered waypoints identify the two playable circuits in the existing 1 km bake.
// Resolve every vertex against the centreline data. A missing waypoint disables
// its course instead of drawing a shortcut through a building.
function circuits(roads){
  const nodes=new Map();
  for(const road of roads)for(const point of road.points)nodes.set(point.join(','),point);
  const street=[[11.4,18.5],[64.7,18.7],[108.5,19.1],[114.7,19],[179.4,18.5],[206.2,18.3]];
  const home=[[204.6,-107.1],[168.9,-106.5],[109.9,-106.7],[68,-105.4],[51.7,-105.4],
    [13.3,-105.5],[13.1,-75.9],[12.9,-60.6],[12.3,-16.9],street[0]];
  const blocks=[
    [[205.5,-37.5],[204.7,-96]],
    [[395.6,15.8],[395.9,-105.4],[368.8,-106.6],[338.7,-107],[303.1,-106.3],[269.8,-106],[246.5,-106.6]]
  ];
  return blocks.map(b=>street.concat(b,home).map(p=>nodes.get(p.join(',')))).filter(path=>path.every(Boolean));
}

export function createRoadNetwork(data){
  const roads=decodeRoads(data.r),grid=new Map();
  const school=data.landmarks.find(p=>p.name==='市立美原小学校');
  const loops=circuits(roads);
  const empty=[];
  const candidates=(x,z)=>grid.get(gridKey(x,z))||empty;
  for(const road of roads){
    const {width,points}=road;
    for(let i=1;i<points.length;i++){
      const [x,z]=points[i-1],[u,v]=points[i];
      const length=Math.hypot(u-x,v-z);
      const segment={road,x,z,length,ux:(u-x)/length,uz:(v-z)/length,r:width/2};
      const pad=segment.r+7;
      for(let a=Math.floor((Math.min(x,u)-pad)/24);a<=Math.floor((Math.max(x,u)+pad)/24);a++)
        for(let b=Math.floor((Math.min(z,v)-pad)/24);b<=Math.floor((Math.max(z,v)+pad)/24);b++){
          const key=a*4096+b;
          if(!grid.has(key))grid.set(key,[]);
          grid.get(key).push(segment);
        }
    }
  }
  function covers(x,z,pad=0){
    return candidates(x,z).some(s=>dist2(s,x,z)<(s.r+pad)**2);
  }
  // The road mesh also fills openings through the verge. Keep the exact
  // oriented rectangles in the same 24 m cells for planting and streamed hedges.
  const aprons=new Map();
  function reserveApron(x,z,ux,uz,halfLength,halfWidth){
    const margin=Math.hypot(halfLength,halfWidth)+1;
    const patch={x,z,ux,uz,halfLength,halfWidth};
    for(let i=Math.floor((x-margin)/24);i<=Math.floor((x+margin)/24);i++){
      for(let j=Math.floor((z-margin)/24);j<=Math.floor((z+margin)/24);j++){
        const key=i*4096+j;
        if(!aprons.has(key))aprons.set(key,[]);
        aprons.get(key).push(patch);
      }
    }
  }
  function canPlant(x,z,pad=.6){
    if(covers(x,z,pad))return false;
    for(const a of aprons.get(gridKey(x,z))||empty){
      const dx=x-a.x,dz=z-a.z;
      const along=Math.abs(dx*a.ux+dz*a.uz)-a.halfLength;
      const across=Math.abs(dz*a.ux-dx*a.uz)-a.halfWidth;
      if(along<=pad && across<=pad)return false;
    }
    return true;
  }
  function branch(x,z,ux,uz,pad=0){
    // Ignore tile duplicates, bends and parallel service roads.
    return candidates(x,z).some(s=>Math.abs(ux*s.uz-uz*s.ux)>.46 && dist2(s,x,z)<(s.r+pad)**2);
  }
  function nearest(x,z,yaw){
    const dx=Math.sin(yaw),dz=Math.cos(yaw);
    let score=Infinity,best=null;
    for(const s of candidates(x,z)){
      const d=Math.sqrt(dist2(s,x,z));
      if(d>s.r+2)continue;
      const dot=dx*s.ux+dz*s.uz;
      const cost=d/s.r+2*(1-Math.abs(dot));
      if(cost>=score)continue;
      score=cost;
      const sign=dot<0?-1:1;
      best={width:s.r*2,distance:d,heading:Math.atan2(sign*s.ux,sign*s.uz),id:s.road.id};
    }
    return best;
  }
  return {roads,loops,school:school?[school.x,school.z]:null,covers,branch,nearest,reserveApron,canPlant};
}

// Seam between the 25 m DEM and 100 m DEM: both terrain and wheels share this sampler.
export function blendElevation(x,z,inner,outer){
  const t=clamp((Math.max(Math.abs(x),Math.abs(z))-500)/80,0,1);
  if(t<=0)return inner(x,z);
  if(t>=1)return outer(x,z);
  const a=inner(x,z);
  return a+(outer(x,z)-a)*t*t*(3-2*t);
}

// Local longitudinal and transverse slopes. Sample at axle and tyre contacts.
export function roadAttitude(x,z,yaw,ground){
  const s=Math.sin(yaw),c=Math.cos(yaw);
  const h=(f,r)=>ground(x+s*f+c*r,z+c*f-s*r);
  const a=h(1.32,-.76),b=h(1.32,.76),d=h(-1.32,-.76),e=h(-1.32,.76);
  return {y:(a+b+d+e)*.25,pitch:-Math.atan((a+b-d-e)/5.28),roll:Math.atan((b+e-a-d)/3.04)};
}

// Preserve the original ID for the main piece. Outlying parts have their own
// geometry, collision and destruction state after clipping to the street.
export function streetBuildings(buildings,patch={}){
  const rows=[];
  buildings.forEach((b,i)=>{
    if(!patch[i])rows.push([b,i]);
    else patch[i].forEach((ring,k)=>rows.push([[b[0],b[1],...ring],k?i+'_'+k:i]));
  });
  return rows;
}

// Slice angled and concave footprints into horizontal strips. Between two
// consecutive vertex levels the same edges bound each interval, including
// separate wings of a U-shaped building. Keep the same ID for restoration.
export function footprintStrips(points,box,net){
  // Keep a single inexpensive proxy where its entire perimeter is off the street.
  if(net){
    const {minX,maxX,minZ,maxZ}=box;
    let near=false;
    for(let d=minX;d<maxX && !near;d+=2)
      near=net.covers(d,minZ,.6) || net.covers(d,maxZ,.6);
    for(let d=minZ;d<=maxZ && !near;d+=2)
      near=net.covers(minX,d,.6) || net.covers(maxX,d,.6);
    if(!near)return [box];
  }
  const area=Math.abs(points.reduce((sum,[x,z],i)=>{
    const [a,b]=points[(i+1)%points.length];return sum+x*b-a*z;
  },0))*.5;
  if(area>=(box.maxX-box.minX)*(box.maxZ-box.minZ)*.965)return [box];
  const swap=box.maxX-box.minX>box.maxZ-box.minZ;
  const ring=swap?points.map(([x,z])=>[z,x]):points;
  const levels=[...new Set(ring.map(p=>p[1]))].sort((a,b)=>a-b);
  const out=[];
  for(let i=1;i<levels.length;i++){
    const low=levels[i-1],high=levels[i],mid=(high+low)/2;
    if(high-low<.001)continue;
    const hits=[];
    for(let j=0;j<ring.length;j++){
      const [x,z]=ring[j],[u,v]=ring[(j+1)%ring.length];
      if((z<=mid)===(v<=mid))continue;
      const slope=(u-x)/(v-z);
      hits.push([x+(low-z)*slope,x+(high-z)*slope]);
    }
    hits.sort((a,b)=>(a[0]+a[1])-(b[0]+b[1]));
    for(let k=1;k<hits.length;k+=2){
      const [a,b]=hits[k-1],[c,d]=hits[k];
      const n=Math.max(1,Math.ceil(Math.min(high-low,Math.max(Math.abs(b-a),Math.abs(d-c)))/.65));
      for(let j=0;j<n;j++){
        const left=a+(b-a)*(b<a?j+1:j)/n,right=c+(d-c)*(d>c?j+1:j)/n;
        const bottom=low+(high-low)*j/n,top=low+(high-low)*(j+1)/n;
        const [minX,maxX,minZ,maxZ]=swap?[bottom,top,left,right]:[left,right,bottom,top];
        if(maxX-minX>.001 && maxZ-minZ>.001)out.push({minX,maxX,minZ,maxZ,bldId:box.bldId});
      }
    }
  }
  return out.length?out:[box];
}
