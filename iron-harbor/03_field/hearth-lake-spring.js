import * as T from './vendor/three.module.min.js';

// A spring born in a seam of calcite. Three stepped, scalloped pools lead
// towards the landing. No colliders or new lights, and only batched meshes.
export function makeSpring(scene){
 const groups=Array.from({length:3},()=>({p:[],c:[],uv:[],idx:[]}));
 let state=61272;const rng=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
 const color=new T.Color();
 function vert(g,x,y,z,c,u=0,v=0){const i=g.p.length/3;g.p.push(x,y,z);color.set(c);g.c.push(color.r,color.g,color.b);g.uv.push(u,v);return i;}
 function quad(g,a,b,c,d){g.idx.push(a,b,c,a,c,d);}
 const rock=groups[0],wet=groups[1],fall=groups[2],N=84;
 const terrace=[
  {x:6.5,z:-14.45,y:3.17,rx:2.84,rz:1.42,base:1.7},
  {x:5.6,z:-12.96,y:1.74,rx:3.11,rz:1.46,base:.51},
  {x:4.21,z:-10.9,y:.46,rx:2.93,rz:1.99,base:-.73}
 ];
 const ring=(t,a,r=1)=>{const f=1+.15*Math.sin(3*a+.9*t.y)+.073*Math.cos(5*a+.82*t.y)+.033*Math.sin(12*a);
  return [t.x+Math.cos(a)*f*t.rx*r,t.z+(Math.sin(a)*t.rz-.72*Math.cos(a))*f*r];};
 for(const t of terrace){
   const levels=[[t.base-.1,.75,0x1e3438],[t.base+.14,.84,0x254345],[t.y-.41,.85,0x354d49],[t.y-.32,.98,0x576459],[t.y-.255,1.015,0x79816b],[t.y-.19,.99,0x3b514c],[t.y-.1,1.02,0x617e73],[t.y-.035,1.03,0x9ca693],[t.y,1,0x839d8e],[t.y-.032,.94,0x436e62],[t.y-.07,.86,0x315653]];
   let prev=null;
   for(const [cy,r,c] of levels){const now=[];for(let j=0;j<N;j++){const a=j/N*6.2831853,[x,z]=ring(t,a,r),grain=.035*Math.sin(6*a+t.y)+.020*Math.sin(15*a);
    now.push(vert(rock,x,cy+grain,z,c));} if(prev) for(let j=0;j<N;j++)quad(rock,prev[j],now[j],now[(j+1)%N],prev[(j+1)%N]);prev=now;}
   const center=vert(wet,t.x,t.y-.057,t.z,0x81ae9e),inside=[];
   for(let j=0;j<N;j++){const a=j/N*6.2831853,[x,z]=ring(t,a,.935);inside.push(vert(wet,x,t.y-.057,z,0x70a89c));}
   for(let j=0;j<N;j++)wet.idx.push(center,inside[(j+1)%N],inside[j]);
 }
 // Broken sheets of water, not identical straight plumes: curl over the lip
 // and fold back into the next pool. Use an edge alpha rather than solid neon.
 function sheet(t,a0,aw,bottom,seed){
  const cols=16,rows=10,ids=[];
  for(let i=0;i<=rows;i++){ids[i]=[];const v=i/rows;
   for(let j=0;j<=cols;j++){const u=j/cols,a=a0+aw*u;
    const [x,z]=ring(t,a,1+.075*Math.sin(Math.PI*v*.82)+v*.07);
    const y=t.y-.018-(t.y-bottom)*v*v+.024*Math.sin(6*a+t.y)*(1-v);
    ids[i][j]=vert(fall,x+.025*Math.sin(u*18+seed)*v,y,z,0xdce9d7,u,v);
   }}
  for(let i=0;i<rows;i++)for(let j=0;j<cols;j++)quad(fall,ids[i][j],ids[i+1][j],ids[i+1][j+1],ids[i][j+1]);
 }
 sheet(terrace[0],1.34,.63,1.69,0);sheet(terrace[0],2.12,.22,1.69,9);sheet(terrace[1],1.46,.87,.53,1);sheet(terrace[2],1.37,.53,-.61,7);sheet(terrace[2],2.07,.35,-.62,5);
 // A fan of slender source rivulets emerges from the darker rear cleft.
 for(let j=0;j<8;j++){const u=j/7,x=6.48+u*.97,z=-14.64+u*.27,d=.075+rng()*.13,off=rng()*.3;
  const rows=14;
  for(let i=0;i<rows;i++){const v=i/rows,w=(i+1)/rows;
   const p=(q,s)=>vert(fall,x-.13*q+q*q*.18+s*d,5.00+off-q*(1.87+off),z+q*.45,0xc9dece,s,q);
   quad(fall,p(v,0),p(w,0),p(w,1),p(v,1));}}
 // A distant, broken shoreline frames a sliver of the old sea route.
 function bank(x,z,w,h,d,shade){
  const n=18,r=Array.from({length:n},()=>.79+rng()*.27);let prev=null;
  for(const [yy,sz] of [[-.95,1],[.07,.97],[.64,.78],[1,.48],[1.13,.18]]){
   const rr=[];for(let j=0;j<n;j++){const a=j/n*Math.PI*2;
    const dx=Math.cos(a)*w*sz*r[j];rr.push(vert(rock,x+dx+yy*.69,h*yy+.10*Math.sin(a*4+shade)+.28*yy*Math.sin(a*3+shade),z+Math.sin(a)*d*sz*r[j],shade));}
   if(prev)for(let j=0;j<n;j++)quad(rock,prev[j],rr[j],rr[(j+1)%n],prev[(j+1)%n]);prev=rr;}
  for(let j=1;j<n-1;j++)rock.idx.push(prev[0],prev[j+1],prev[j]);
 }
 // Build the mineral shelves into the right bank instead of freestanding
 // rings. Weathered fins cut the shelves obliquely, sharing one rock batch.
 function fin(x,z,height,width,depth,tilt,c){
  const pp=[[-.95,0,.33],[-.72,.45,.5],[-.47,.77,.15],[-.33,1.00,.1],[.08,1.10,-.21],[.65,1.04,-.46],[1,.37,-.32],[.9,0,.30]];
  let pr; for(let k=0;k<4;k++){const q=k/3,rr=pp.map(([a,b,h],j)=>vert(rock,x+a*width+b*tilt+.06*Math.sin(j*2.4),-.7+b*height+.12*Math.sin(j*.9+q),z+q*depth+h*depth,c));
  if(pr)for(let j=0;j<rr.length;j++)quad(rock,pr[j],rr[j],rr[(j+1)%rr.length],pr[(j+1)%rr.length]);pr=rr;}
  for(let j=1;j<pr.length-1;j++)rock.idx.push(pr[0],pr[j],pr[j+1]);
 }
 fin(8.00,-16.8,5.58,3.3,2.8,-.81,0x4e6366);
 fin(9.12,-13.2,4.49,2.9,3.6,-1.36,0x485c61);
 fin(8.13,-10.3,2.98,1.62,2.6,-.72,0x526865);
 fin(7.02,-7.90,1.94,1.48,3.8,-.62,0x3f565f);
 fin(3.12,-12.39,1.72,.68,1.5,-.01,0x475c5e);
 fin(1.86,-10.71,1.02,1.36,2.1,.45,0x425451);
 fin(-6.44,-22.5,3.7,3.3,4.2,-1.11,0x3a535d);
 fin(-3.03,-24.1,3.11,1.8,2.6,-1.18,0x3b505b);
 bank(8.3,-17.6,5.45,4.65,4.2,0x384b51);bank(12,-15,4.7,5.40,6.2,0x33484d);
 bank(-9.1,-24.9,7.2,2.8,3.3,0x344753);bank(-3.8,-28.2,3.4,1.5,2.2,0x354a50);
 bank(6.0,-27.8,6.3,2.83,3,0x30434d);bank(2.8,-27.3,2.1,1.2,1.2,0x385059);
 const uniforms={t:{value:0}};
 const vertSrc='varying vec3 w; varying vec2 st; varying vec3 ink;varying vec3 nn;void main(){w=position;st=uv;ink=color;nn=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
 const prefix='uniform float t;varying vec3 w;varying vec2 st;varying vec3 ink;varying vec3 nn;float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}float noise2(vec2 p){vec2 f=fract(p);f=f*f*(3.-2.*f);vec2 i=floor(p);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}';
 const fragments=[
  'vec2 uv=w.xz*vec2(.62,.68)+vec2(w.y*.34,w.y*1.5);float marb=noise2(uv*2.8)*.55+noise2(uv*7.0)*.28+noise2(uv*22.)*.10;float large=noise2(uv*.63);float phase=w.y*6.2+1.87*w.x-.52*w.z+5.4*large+4.3*marb;float fossil=smoothstep(.76,.98,sin(phase*2.+.8*marb))*smoothstep(.36,.74,marb+large*.21);float strata=.85+.19*sin(phase)+.21*marb;vec3 fn=normalize(cross(dFdx(w),dFdy(w)));if(dot(fn,cameraPosition-w)<0.)fn=-fn;vec3 n=normalize(mix(fn,faceforward(normalize(nn),w-cameraPosition,nn),.30));float ed=max(0.,dot(n,normalize(vec3(-.46,.68,.4))));float reach=exp(-.15*length(w.xz-vec2(4.9,-12.1)));float moss=smoothstep(.58,.86,large+.32*marb)*smoothstep(.3,.8,n.y);vec3 c=ink*(.22+.42*ed)*strata*mix(.63,1.15,marb+.4*large);c+=vec3(.033,.038,.033)*fossil*(.08+.77*ed);c+=vec3(.002,.021,.026)*reach*(.32+ed)*(.71+.29*sin(w.x*6.+w.y*10.+sin(t*.55+w.z)));c=mix(c,vec3(.021,.056,.038),moss*.36);c=mix(c,vec3(.003,.011,.018),smoothstep(22.,52.,distance(w,cameraPosition))*.86);gl_FragColor=vec4(c,1.);',
  'float p=.48*sin(w.x*6.+t*.69+w.z*3.6)+.52*sin(w.z*6.8-t*.88+sin(w.x*2.7));vec3 c=ink*(.25+.23*smoothstep(.22,.78,p));gl_FragColor=vec4(c,1.);',
  'float u=st.x,v=st.y;float veil=noise2(vec2(u*88.+2.5*noise2(vec2(u*17.,v*7.-t*.79)),v*7.1-t*2.4));float silk=smoothstep(.32,.87,veil);float edge=smoothstep(0.,.09,u)*(1.-smoothstep(.81,1.,u));float mist=.17*smoothstep(.77,1.,v);float holes=noise2(vec2(u*11.+v*1.8,v*2.2-t*.68));float a=edge*(.093+silk*.55+mist)*(.3+.7*smoothstep(.16,.67,holes));vec3 c=mix(vec3(.047,.161,.185),vec3(.32,.68,.65),.25+.71*silk);gl_FragColor=vec4(c,a);'
 ];
 const obj=groups.map((g,i)=>{const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(g.p,3));geo.setAttribute('color',new T.Float32BufferAttribute(g.c,3));geo.setAttribute('uv',new T.Float32BufferAttribute(g.uv,2));geo.setIndex(g.idx);geo.computeVertexNormals();
  const mat=new T.ShaderMaterial({uniforms,vertexColors:true,side:T.DoubleSide,transparent:i===2,depthWrite:i!==2,vertexShader:vertSrc,fragmentShader:prefix+'void main(){'+fragments[i]+'\n#include <colorspace_fragment>\n}'});
  const m=new T.Mesh(geo,mat);m.name=['Calcite rimstone and receding shoreline','Still pools','Spring and overflow veils'][i];scene.add(m);return m;});
 return {update(t){uniforms.t.value=t;},dispose(){for(const m of obj){scene.remove(m);m.geometry.dispose();m.material.dispose();}}};
}