import * as T from '../vendor/three.module.min.js'
import {road} from './travel.mjs?v=1'
const {sin,cos,abs,max,min}=Math
let region=0
export function ground(x,z){
 const a=x-road(-z)
 return .55*sin(z*.11)+.32*cos(z*.23+x*.19)+.5+max(0,a-3)*(.1+.07*sin(.09*z)) + ([1,3,4].includes(region)?max(0,-a-4)*(.11+.067*sin(z*.13)+.04*cos(z*.34)):min(0,a+4+2*sin(z*.2))*.38)+min(1,abs(a)*.12)*sin(.56*x+.16*z)*.42
}
export function release(root){
 const mats=new Set()
 root.traverse(o=>{o.geometry?.dispose();if(o.material)mats.add(o.material);if(o.isInstancedMesh||o.isLight)o.dispose()})
 mats.forEach(m=>m.dispose());root.removeFromParent()
}
export function batches(root,dynamic=false){
 const mat=new T.MeshStandardMaterial({flatShading:true,roughness:.94})
 // Cut away foreground scenery when the camera passes a tree or gate.
 const focus={value:new T.Vector3()}
 if(!dynamic)mat.onBeforeCompile=sh=>{
  sh.uniforms.focus=focus
  sh.vertexShader='uniform vec3 focus; varying float obstruction;\n'+sh.vertexShader.replace('#include <project_vertex>',`
  #include <project_vertex>
  vec3 viewTo=focus-cameraPosition;
  vec3 delta=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz-cameraPosition;
  float k=dot(delta,viewTo)/max(.01,dot(viewTo,viewTo));
  float size=max(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz));
  obstruction=step(1.1,size)*(1.-smoothstep(.82,.99,k))*(1.-smoothstep(1.3,2.75,length(delta-k*viewTo)-size*.5));
  `)
  sh.fragmentShader='varying float obstruction;\n'+sh.fragmentShader.replace('#include <clipping_planes_fragment>',`
  #include <clipping_planes_fragment>
  if(obstruction>.05 && fract(dot(floor(gl_FragCoord.xy),vec2(.52,.33)))<obstruction*.91)discard;
  `)
 }
 const dummy=new T.Object3D(),color=new T.Color(),groups={}
 const shapes={box:new T.BoxGeometry(),stone:new T.DodecahedronGeometry(.55),cone:new T.ConeGeometry(.64,1,7),log:new T.CylinderGeometry(.4,.55,1,7),gem:new T.OctahedronGeometry(.6)}
 function put(type,c,x,y,z,w,h,l,rx=0,ry=0,rz=0){
  const g=groups[type]??={data:[],n:0}
  dummy.position.set(x,y,z);dummy.scale.set(w,h,l);dummy.rotation.set(rx,ry,rz,'YXZ');dummy.updateMatrix()
  if(dynamic){
   if(!g.mesh)create(type,g,1300)
   g.mesh.setMatrixAt(g.n,dummy.matrix);g.mesh.setColorAt(g.n++,color.set(c))
  }else g.data.push([dummy.matrix.clone(),color.set(c).clone()])
 }
 function create(type,g,n){
  const m=g.mesh=new T.InstancedMesh(shapes[type],mat,n)
  m.castShadow=m.receiveShadow=dynamic||type!=='gem';m.frustumCulled=!dynamic;root.add(m)
 }
 put.focus=focus
 put.finish=()=>{
  for(const [type,g] of Object.entries(groups)){
   if(!dynamic){create(type,g,g.data.length);g.data.forEach(([a,c],i)=>{g.mesh.setMatrixAt(i,a);g.mesh.setColorAt(i,c)});g.data=[]}
   else{g.mesh.count=g.n;g.n=0;g.mesh.instanceMatrix.needsUpdate=true;g.mesh.instanceColor.needsUpdate=true}
  }
 }
 return put
}
export function landscape(scene,id,day){
 region=id
 const root=new T.Group();scene.add(root)
 const put=batches(root),snow=id===2,fall=id===1||id===4
 const grass=[0x88ac47,0xc89143,0xe5f3fa,0x86b946,0x937047,0x67b875][id]
 let seed=day*1821
 function rand(){seed=seed*16807%2147483647;return seed/2147483647}
 const col=new T.Color(),c2=new T.Color()
 const geo=new T.PlaneGeometry(124,232,228,352).rotateX(-Math.PI/2).translate(2,0,-64)
 const pos=geo.attributes.position,colors=[]
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i),z=pos.getZ(i),y=ground(x,z),a=abs(x-road(-z))
  pos.setY(i,y)
  col.set(grass).multiplyScalar(.86+rand()*.2+.1*sin(x+z*.3)+.11*sin(x*.56-z*.55))
  col.lerp(c2.set(snow?0xadc1ce:0xd9b27a),max(0,min(1,3.55-a+rand()*.52))*(a<.55?.72:1))
  if(y<-.48)col.lerp(c2.set(0xcabd8b),.72)
  colors.push(col.r,col.g,col.b)
 }
 geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeVertexNormals()
 const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,flatShading:true}))
 mesh.receiveShadow=true;root.add(mesh)
 // Layered ridges beyond the lake
 for(let i=0;i<95;i++){
  const t=i*2.4,r=94+rand()*107,h=9+rand()*31
  const x=cos(t)*r,z=sin(t)*r-60
  if(x>-55&&x<65&&z>-183&&z<48)continue
  put('cone',rand()>.5?0x526c79:0x698b8d,x,h*.38-2,z,h*1.75,h,h*1.43,0,t)
  if(h>28)put('cone',0xe6edf6,x,h*.78-2,z,h*.36,h*.204,h*.294,0,t)
 }
 for(let l=0;l<3;l++){
  const ridge=new T.PlaneGeometry(1,1,156,15)
  const v=ridge.attributes.position
  for(let i=0;i<v.count;i++){
   const angle=(v.getX(i)+.5)*Math.PI*2,f=v.getY(i)+.5
   const wave=sin(angle*5+l)+.65*cos(angle*11+l*5)+.35*sin(angle*23)+.22*cos(angle*44+l)
   const r=55+l*28+f*24+wave*4+rand()*2
   const h=(12+wave*5+l*7)*f-4+rand()*2
   v.setXYZ(i,cos(angle)*r,h,sin(angle)*r*1.77-62)
  }
  ridge.computeVertexNormals()
  const m=new T.Mesh(ridge,new T.MeshLambertMaterial({color:[0x386d62,0x3e6171,0x617589][l],side:T.DoubleSide,flatShading:true}))
  root.add(m)
 }
 function tree(x,z,h,pine){
  const y=ground(x,z)
  put('log',0x65422e,x,y+h*.31,z,h*.075,h*.76,h*.075)
  for(let j=0;j<3;j++){
   const c=snow?0xddeafa:id===3?[0xffa5af,0xffcbcb,0xffe0ce][j]:fall?[0xbe4623,0xe78320,0xfbbf37][j]:[0x316246,0x519039,0x99bd39][j]
   const w=h*(.54-.1*j)
   if(pine)put('cone',snow&&j?c:[0x174736,0x26624b,0x3c7853][j],x,y+h*(.43+j*.19),z,w,h*.57,w,0,j)
   else put('stone',c,x+cos(j*2.5)*h*.14,y+h*(.58+.12*j),z+sin(j*2.5)*h*.18,w+.4,h*.52,w+.7,0,j)
  }
 }
 for(let i=0;i<510;i++){
  const z=34-rand()*198,x=road(-z)+9+rand()*43
  if(abs(z+99)<12&&x<27)continue
  tree(x,z,3+rand()*8,rand()<(snow?.91:.43))
 }
 for(let i=0;i<18;i++){
  const z=-i*9+rand()*6
  if(i%6===3&&ground(road(-z)-5,z)>-.5)tree(road(-z)-5,z,5+rand()*2,false)
 }
 // Hamlet with steep tiled roofs and a watchtower
 if(id===3||id===1||id===4){
  for(let j=0;j<185;j++){
   const z=36-rand()*201,x=road(-z)-12-rand()*38
   if(id===1&&j%4)continue
   tree(x,z,4+rand()*6,id===4)
  }
 }
 function house(x,z,h,w,tower){
  const y=ground(x,z)-.9
  put(tower?'log':'box',id===4?0x58516a:0xead3a6,x,y+h/2,z,w,h,w)
  put('cone',snow?0xf8fafa:id===4?0x442d49:0xa0402b,x,y+h+w*.47,z,w*1.51,w,w*1.51,0,.2)
  for(let j=0;j<4;j++){
   const t=j*Math.PI/2
   put('box',0x533528,x+sin(t)*w*.503,y+h*.72,z+cos(t)*w*.503,.62,1,.12,0,t)
  }
  if(tower){put('log',0x633923,x,y+h+w,z,.12,4,.12);put('box',0xbd2836,x+1,y+h+w+1.5,z,2,.9,.1)}
 }
 const mills=[]
 if(id===1){
  for(const d of [29,81,137]){
   const x=road(d)-15,y=ground(x,-d)
   house(x,-d,9,5,true);mills.push([x,y+7,-d+2.74])
   for(let i=0;i<27;i++){
    const u=road(d)-8-.8*i,v=-d+9
    put('log',0x844727,u,ground(u,v)+.6,v,.14,1.4,.14)
    put('box',0x91522c,u,ground(u,v)+.95,v,.96,.15,.13,0,0,-.13)
   }
  }
 }
 if(id===2||id===4){
  for(const d of id===4?[67,72,130]:[102]){
   const x=road(d)
   for(const sign of [-1,1]){
    house(x+sign*6,-d,15,5,true)
    put('box',snow?0x8996a4:0x50445a,x+sign*14,4,-d,16,12,3)
    for(let j=0;j<8;j++)put('box',snow?0xe3eaf1:0x443752,x+sign*(7+j*2),10.6,-d,1.2,1.24,2.95)
    put('box',0x982038,x+sign*3.54,6,-d+1.62,1.4,5,.18)
   }
   put('box',0x655864,x,9,-d,11,3.8,3)
  }
 }
 if(id===0||id===5){
  for(let j=0;j<(id===5?12:4);j++){
   const x=-16-rand()*26,z=8-rand()*164
   put('stone',0x693b21,x,-1.08,z,6,1.9,2.46)
   put('log',0x553723,x,2,z,.14,6,.14)
   put('cone',j%3?0xfff3c6:0xc24528,x+1.1,2.5,z,2.46,4,.28,0,0,.39)
  }
 }
 for(const d of id===4?[]:id===2?[148]:id===5?[41,52,69,90,121,148]:[38,99,148]){
  const x=road(d)+16
  house(x+7,-d,12,5,true)
  for(let j=0;j<6;j++)house(x+j%2*9,-d-9+Math.floor(j/2)*7,4+rand()*2,4.5,false)
 }
 for(let i=0;i<1100;i++){
  const z=26-rand()*174,x=road(-z)+(rand()>.46?1:-1)*(3.1+rand()*8),y=ground(x,z)
  const k=.1+rand()**4*1.2
  if(y> -1.55)put('stone',rand()>.56?0x84837b:0xa19073,x,y,z,k,k*.86,k,0,i)
 }
 for(let j=0;j<17;j++){
  const z=4-j*9.5,x=road(-z)+3.56,y=ground(x,z)
  put('log',0x6f432a,x,y+1.2,z,.14,2.7,.14)
  put('box',0x875432,x,y+2,z,1.34,.42,.13,0,.15,.09)
 }
 // Wind-blown grass and flowering meadows
 const g=new T.BufferGeometry(),vertices=[],tints=[]
 for(let i=0;i<31500;i++){
  const z=21-rand()*161,x=road(-z)+(rand()>.35?1:-1)*(2.8+rand()**1.4*10),y=ground(x,z)
  if(y<-.75)continue
  const k=.14+rand()*.33,w=.045+rand()*.06
  col.set(grass).multiplyScalar(.47+rand()*.57)
  vertices.push(x-w,y-.08,z,x+w,y-.08,z,x+.14,y+k,z+.1)
  tints.push(col.r,col.g,col.b,col.r,col.g,col.b)
  col.lerp(c2.set(0xffed92),.48);tints.push(col.r,col.g,col.b)
  if(!snow&&rand()<.063)put('gem',[0xfff8dd,0xffc632,0xff7160,0xb490ff][i%4],x+.12,y+k,z,.16,.17,.16)
 }
 g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setAttribute('color',new T.Float32BufferAttribute(tints,3))
 g.computeVertexNormals()
 const wind={value:0},mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
 mat.onBeforeCompile=sh=>{sh.uniforms.wind=wind;sh.vertexShader='uniform float wind;\n'+sh.vertexShader.replace('#include <begin_vertex>','vec3 transformed=position;if(gl_VertexID%3==2)transformed.x+=.144*sin(position.z*.88+position.x*.69+wind*2.5);')}
 const blades=new T.Mesh(g,mat);blades.receiveShadow=true;root.add(blades)
 put.finish()
 return {root,wind,mills,focus:put.focus}
}
