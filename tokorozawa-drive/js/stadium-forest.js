// Local art pilot. It must not change the road, terrain or festival.
export const STADIUM = Object.freeze({ x:-4274.1, z:-3708.2, radius:320 });
export const inStadiumForest = (x,z) => (x-STADIUM.x)**2+(z-STADIUM.z)**2<STADIUM.radius**2;

export function cedarCards(T, planes, width, from, to) {
  const vertices=[], uv=[], indices=[];
  for(let i=0;i<planes;i++){
    const angle=i*Math.PI/planes, x=Math.cos(angle)*width*.5,z=Math.sin(angle)*width*.5;
    const o=vertices.length/3;
    vertices.push(-x,from,-z,x,from,z,x,to,z,-x,to,-z);
    uv.push(0,0,1,0,1,1,0,1);
    indices.push(o,o+1,o+2,o,o+2,o+3);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  return geo;
}
