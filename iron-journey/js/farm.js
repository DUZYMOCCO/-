import * as T from '../vendor/three.module.min.js'
import {batches} from './world.js?v=3'
const {sin,cos}=Math
export function farm(scene,levels){
 const root=new T.Group(),put=batches(root)
 scene.add(root)
 const wood=0x845331,white=0xffe8b6,tile=0xa54628
 let n=987
 const rnd=()=>((n=n*16807%2147483647)/2147483647)
 const box=(c,x,y,z,w,h,d,a=0,r=0)=>put('box',c,x,y,z,w,h,d,0,a,r)
 // Continuous surfaces must not use the foreground occlusion shader.
 const groundMat=new T.MeshLambertMaterial({vertexColors:true})
 function surface(x,y,z,w,h,d,color){
  const geo=new T.BoxGeometry(w,h,d,Math.ceil(w/1.5),1,Math.ceil(d/1.5))
  const colors=[],base=new T.Color(color)
  for(let i=0;i<geo.attributes.position.count;i++){
   const u=geo.attributes.position.getX(i),v=geo.attributes.position.getZ(i)
   const tint=base.clone().multiplyScalar(.94+.12*sin(u*.81+v*.44)+.08*rnd())
   colors.push(tint.r,tint.g,tint.b)
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  const m=new T.Mesh(geo,groundMat);m.position.set(x,y,z);m.receiveShadow=true;root.add(m)
 }
 surface(20,-1.2,0,56,2.4,110,0x99bd4a)
 surface(-39,-1.2,0,48,2.4,110,0x7caa46)
 for(let k=0;k<120;k++){
  const z=rnd()*84-48,x=k%2?-15:-8
  put('stone',k%3?0x959575:0x718452,x,-.28,z,1+rnd(),1.1,1.8)
 }
 surface(-1,.01,0,3.3,.045,48,0xd3af74)
 surface(0,.015,-4,16,.055,2.8,0xd3af74)
 for(let j=0;j<15;j++)box(wood,-16+j*.6,.13,-4,.57,.23,3.25)
 for(const z of [-5.45,-2.55]){
  box(wood,-11.8,1.05,z,9,.15,.12)
  for(let j=0;j<5;j++)box(wood,-16+j*2.1,.28,z,.19,2,.19)
 }
 for(let k=0;k<104;k++){
  const a=k*2.4,r=48+rnd()*40,h=11+rnd()*24
  put('cone',k%2?0x4b7975:0x79977b,cos(a)*r,2,sin(a)*r,h*1.9,h,h*1.8)
 }
 function tree(x,z,h){
  put('log',wood,x,h*.33,z,.37,h*.8,.37)
  for(let j=0;j<3;j++)put('stone',[0x397749,0x6ea436,0xb3c743][j],x+cos(j*3)*.74,h*(.65+j*.12),z+sin(j*3)*.77,3.4-j*.34,3.1,3.1,0,j)
 }
 for(let i=0;i<170;i++){
  const z=rnd()*72-43,x=rnd()*80-40
  if((x<-17&&Math.abs(z+10)>6)||x>16||(z<-18&&x>-7))tree(x,z,3+rnd()*6)
 }
 function cottage(x,z,color,scale=1){
  const k=scale
  box(white,x,1.7*k,z,5*k,3.4*k,4*k)
  for(const j of [-1,1]){
   box(color,x+1.39*j*k,4.12*k,z,3.4*k,.32*k,5*k,0,-j*.55)
   box(wood,x+j*2.4*k,1.7*k,z+2*k,.21*k,3.42*k,.22*k)
   box(wood,x+1.54*j*k,1.96*k,z+2.01*k,1.1*k,1.3*k,.14*k)
   box(0x53767b,x+1.54*j*k,1.96*k,z+2.1*k,.92*k,1.14*k,.05*k)
  }
  for(let j=0;j<9;j++)box(white,x,(3.48+j*.18)*k,z,(5-.54*j)*k,.19*k,4*k)
  box(wood,x,1.12*k,z+2*k,1.28*k,2.24*k,.22*k)
  box(0x774e3b,x+1.68*k,4.54*k,z-.7*k,.69*k,2*k,.71*k)
 }
 cottage(-4.1,-11,tile);cottage(6,-11,0x426375,1.14);cottage(13,-12,0xa75535)
 cottage(-21,-6,0x446563,1.3)
 put('log',white,-19,4,-14,5.6,10,5.6)
 put('cone',tile,-19,10.3,-14,6,3.8,6)
 for(let j=0;j<4;j++){
  const x=2.3+j*3.2
  surface(x,.045,4,2.9,.08,12,0x946034)
  for(let i=0;i<20;i++)for(let k=0;k<4;k++){
   const h=.37+rnd()*.25+.06*levels[0],u=x+k*.57-.84,z=-1.7+i*.58
   const herb=j===0&&levels[1]
   put('cone',herb?0x327b53:0xb6aa2d,u,h*.44,z,.28,h,.28)
   put('gem',herb?0xbd92dc:0xffd456,u,h,z,.28,.41,.27,0,i,.18)
  }
 }
 for(const z of [-2.36,10.2]){
  for(let j=0;j<9;j++)box(wood,1+j*1.5,.46,z,.12,1.1,.12)
  for(let i=0;i<8;i++)box(wood,1.75+i*1.5,.65,z,1.5,.13,.11)
 }
 for(let k=0;k<1+levels[0];k++)put('log',0xd79436,10+k*1.27,.65,-6,1.5,1.21,1.5,Math.PI*.5)
 for(let k=0;k<levels[2];k++){
  const x=-5.55+k*1.45
  box(wood,x,1,-.7,.14,2.04,.17)
  put('log',0xe8d198,x,1.64,-.7,1.3,.2,1.3,Math.PI*.5)
  put('log',0xae3823,x,1.64,-.56,.62,.19,.62,Math.PI*.5)
 }
 for(let j=0;j<1600;j++){
  const x=rnd()*24-8,z=rnd()*26-12
  if(Math.abs(z+4)<1.65||Math.abs(x+1)<1.95||(x>0&&x<13&&z<11))continue
  put('cone',0x739333,x,.14,z,.15,.38,.13)
  if(j%3===0)put('gem',j%2?0xfff6ae:0xff9066,x,.34,z,.21,.23,.23)
 }
 // Well, handcart and shaded benches beside the bridge.
 for(let i=0;i<12;i++){
  const a=i*Math.PI/6
  box(0x92877a,-5+cos(a)*.9,.43,-6.6+sin(a)*.9,.51,.83,.38,Math.PI/2-a)
 }
 for(const j of [-1,1]){
  box(wood,-5+j*.83,1.34,-6.6,.14,2.65,.14)
  box(tile,-5+j*.62,2.61,-6.6,1.59,.16,2.48,0,-j*.38)
  put('log',wood,-3.55+j*.75,.53,5,1,.15,1,0,0,Math.PI/2)
  box(wood,-3.55+j*.66,.92,5,.12,.6,2)
 }
 box(wood,-3.55,.64,5,1.5,.22,2)
 for(let k=0;k<12;k++)put('stone',k%2?0xe47421:0xedb632,-4+k%3*.43,1,4.26+Math.floor(k/3)*.46,.54,.54,.54)
 put.finish()
 return {root,focus:put.focus}
}
export function farmWorkers(s,t,put){
 for(let i=0;i<4;i++){
  const a=t*.58+i*Math.PI*.5
  put('box',0x835030,-19+cos(a)*3.2,7.5+sin(a)*3.2,-10.74,6.5,.2,.22,0,0,a)
  put('box',0xf0dbaa,-19+cos(a)*4.3,7.5+sin(a)*4.3,-10.59,4.5,1.1,.11,0,0,a)
 }
 // Keep farm poses separate from the saved positions of soldiers in the field.
 return s.reserve.map((p,i)=>{
  const row=Math.floor(i/8),side=i%8
  const x=[1.1,4,7.15,-4.8,10.4,13.45,-1,-6.5][side]
  const z=1.1+row*1.7+sin(t*.48+i)*.55+(side%3)*.64
  return {...p,x,z,face:side%2?1.4:-1.4,farming:true,walk:.44,flash:0,swing:0}
 })
}
