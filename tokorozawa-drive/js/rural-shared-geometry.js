import * as T from '../vendor/r188/three.module.min.js';
// Only four distinct corners per plant. Store the actual endpoints, avoiding
// rounding a second time when reconstructing the skewed tops of rice tufts.
function instanced(material,name,kind,arrays,count,bounds) {
  const g=new T.InstancedBufferGeometry(), row=kind==='row';
  g.instanceCount=count;
  const n=row?ROW_VERTICES:4;
  g.setAttribute('position',new T.BufferAttribute(new Float32Array(n*3),3));
  g.setAttribute('uv',new T.BufferAttribute(new Float32Array(n*2),2));
  g.setIndex(new T.BufferAttribute(arrays[0],1));
  const m=material;
  m.vertexColors=false;
  let setup,main;
  if(row){
    const t=new T.DataTexture(arrays[1],n*2,count,T.RGBAFormat,T.FloatType);
    t.needsUpdate=true;
    g.userData.table=t;
    setup='uniform highp sampler2D rowData;';
    main=`
      vec4 a=texelFetch(rowData,ivec2(gl_VertexID*2,gl_InstanceID),0);
      vec4 b=texelFetch(rowData,ivec2(gl_VertexID*2+1,gl_InstanceID),0);
      vec3 coord=a.xyz, ink=b.xyz;
      vec2 tile=vec2(a.w,b.w);`;
  }else{
    const data=new T.InstancedInterleavedBuffer(arrays[1],18);
    for(const [k,size,offset] of [['bottom',4,0],['top',4,4],['tint0',3,8],['tint1',3,11],['region',4,14]])
      g.setAttribute(k,new T.InterleavedBufferAttribute(data,size,offset));
    setup='attribute vec4 bottom,top,region; attribute vec3 tint0,tint1;';
    main=`
      bool right=gl_VertexID==1 || gl_VertexID==2;
      bool highEnd=gl_VertexID>=2;
      vec3 coord=vec3(highEnd?(right?top.y:top.x):(right?bottom.y:bottom.x),
        highEnd?top.z:bottom.z,right?top.w:bottom.w);
      vec3 ink=highEnd?tint1:tint0;
      vec2 tile=vec2(right?region.z:region.x,highEnd?region.w:region.y);`;
  }
  m.customProgramCacheKey=()=>kind;
  m.onBeforeCompile=s=>{
    if(row)s.uniforms.rowData={value:g.userData.table};
    s.vertexShader=setup+'\nvarying vec3 plantTint;\n'+s.vertexShader
      .replace('#include <uv_vertex>',main+'\nplantTint=ink; vMapUv=(mapTransform*vec3(tile,1.)).xy;')
      .replace('#include <begin_vertex>','vec3 transformed=coord;');
    s.fragmentShader='varying vec3 plantTint;\n'+s.fragmentShader.replace('#include <color_fragment>','diffuseColor.rgb*=plantTint;');
  };
  // Position attributes are placeholders; real bounds cover the shader geometry.
  g.boundingBox=bounds;
  g.boundingSphere=bounds.getBoundingSphere(new T.Sphere());
  const obj=new T.Mesh(g,m);
  obj.name=name;
  return obj;
}
export function foliageCards(){
  let data=new Float32Array(18*512),n=0;
  const bounds=new T.Box3(), corner=new T.Vector3();
  return {
    quad(a,b,c,d,color,lo,hi,[u,v,w,h]){
      if((n+1)*18>data.length){const next=new Float32Array(data.length*2);next.set(data);data=next}
      for(const p of [a,b,c,d])bounds.expandByPoint(corner.fromArray(p));
      const col=new T.Color(color);
      data.set([a[0],b[0],a[1],a[2],d[0],c[0],c[1],b[2],col.r*lo,col.g*lo,col.b*lo,col.r*hi,col.g*hi,col.b*hi,u,v,w,h],18*n++);
    },
    mesh(m,name){return instanced(m,name,'card',[new Uint16Array([0,1,2,0,2,3]),data.slice(0,n*18)],n,bounds)}
  };
}
// 21 sections with 9 profile points, plus 64 points for the two end caps.
const ROW_VERTICES=21*9+64;
export function hedgeRows(){
  const ink=new T.Color(),indices=[];
  const bounds=new T.Box3(), corner=new T.Vector3();
  let data=new Float32Array(ROW_VERTICES*8*144),i=0;
  return {
    pt([x,y,z],col,gain,u,w){
      if((i+1)*8>data.length){const next=new Float32Array(data.length*2);next.set(data);data=next}
      bounds.expandByPoint(corner.set(x,y,z));
      ink.set(col).multiplyScalar(gain);
      data.set([x,y,z,u,ink.r,ink.g,ink.b,w],8*i);
      return i++;
    },
    face(a,b,c,d){if(a<ROW_VERTICES)indices.push(a,b,c,a,c,d)},
    mesh(m,name){
      if(i%ROW_VERTICES || indices.length!==1056)throw Error('Unexpected tea row profile');
      return instanced(m,name,'row',[new Uint16Array(indices),data.slice(0,8*i)],i/ROW_VERTICES,bounds)
    }
  };
}
