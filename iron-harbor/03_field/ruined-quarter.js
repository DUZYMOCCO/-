// Stripped masonry where the former surface town stood. No lamps, opening hours or occupied facades.
import {rng,heightAt} from './world.js';
const stone=[0x827971,0x756e6a,0x8b7e71,0xa08d78,0x726b68,0x847469],moss=0x66725a,dust=0x9b8e7d,soot=0x403d3a;
function wall(b,rand,x0,z0,span,h,alongX=true,spacing=1.04){
 const n=Math.ceil(span/spacing),w=span/n;
 for(let i=0;i<n;i++){
  const rise=h(i/(n-1||1)),rows=Math.max(0,Math.floor(rise/.52));
  for(let j=0;j<rows;j++){
   const off=rand()*.047-.02,worn=j===rows-1,d=worn?.53:.6;
   const x=x0+(alongX?i*w:off),z=z0+(!alongX?i*w:off);
   b.box(stone[rand()*stone.length|0],x,j*.52+.21,z,alongX?w*.991:d,.52,alongX?d:w*.993,0,off*.12,worn?off:.001,3);
   // A staggered, shallow course of old facing stones, not stacked cube columns.
   if(j%2===1&&i<n-1)b.box(stone[(i+j)%5],x+(alongX?.35:0),j*.52+.23,z+(!alongX?.35:alongX?.295:0),alongX?.59:.64,.46,alongX?.055:.59,0,0,0,3);
   if(worn&&rand()<.50)b.box(moss,x,j*.52+.477,z,w*(alongX?.74:.44),.037,w*(!alongX?.74:.44),0,off,0,3);
  }
 }
}
function stubs(b,x,y,z){for(let j=0;j<4;j++)b.box(j%2?dust:stone[1],x,y*j/4+y/8,z,.81,y/4+.01,.85,0,0,0,3);}
function rubble(b,r,n){for(let i=0;i<n;i++){
 const side=r()>.5?1:-1,x=side*(2.4+1.05*r()),z=(r()-.44)*5.8,dx=.27+r()*.65;
 b.box(stone[i%6],x,r()*.23+.04,z,dx,.19+r()*.43,.26+r()*.44,r()*.55,r()*3,r()*.34,3);
}}
function fern(b,x,z,r){
 for(let i=0;i<6;i++){const a=i*1.03+r(),h=.44+.45*r(),dx=Math.cos(a),dz=Math.sin(a);
  b.beam(0x59684b,[x,.02,z],[x+dx*.59,h,z+dz*.59],.029);
  for(const s of [-1,1])for(let j=1;j<4;j++){
   const t=j*.23,px=x+dx*.59*t,pz=z+dz*.59*t;
   b.face(i%3?0x617458:0x868967,3,[px,t*h,pz],[px+dx*.2-dz*s*.20,t*h+.13,pz+dz*.2+dx*s*.20],[px+dx*.22,t*h+.10,pz+dz*.22]);
  }
 }
}
function crypt(b){
 // A broken-front tailor's cellar: exterior arch, sloping jambs and a stair throat in deep ambient shadow.
 // A fallen lintel screens the off-axis opening from the road.
 b.box(0x29292c,0,1.48,1.36,2.61,2.97,.08,0,0,0,3);
 for(const s of [-1,1]){
  for(let j=0;j<4;j++)b.box(stone[(j+2)%6],s*1.46,.27+j*.56,2.01,.63,.54,1.53,0,0,0,3);
  b.box(dust,s*1.46,2.30,2.08,.81,.24,1.68,0,0,0,3);
 }
 for(let j=0;j<11;j++){const a=(j+.5)*Math.PI/11;b.box(stone[j%6],1.46*Math.cos(a),2.35+1.4*Math.sin(a),2.04,.61,.425,1.52,0,0,a,3);}
 // Broken exterior paving sits above the cellar threshold: successive treads descend away from the lane.
 for(let i=0;i<6;i++){const top=.63-i*.103;b.box(i%2?0x665f58:0x766e60,0,top/2,3.68-i*.38,2.41,top,.408,0,0,0,3);}
 for(let i=0;i<5;i++)b.box(stone[i%6],-1.88-i*.08,1.04+i*.49,2.92,.63,.47,1.55-i*.12,0,-.08,i*.045,3);
 b.beam(0x574b3d,[-2.22,3.55,2.79],[-.76,2.73,2.88],.26,.24,2);
 b.beam(0x5b5a46,[-2.64,.16,3.6],[-1.86,2.71,2.74],.106,.11,2);
 fern(b,-1.52,3.47,rng(977));
 b.box(0x3b3933,-.61,1.32,1.56,.24,2.5,.12,0,0,-.11,2);
}
export function ruinedPlot(b,k,x,z){
 const r=rng(13451+Math.round(x*23-z*3));
 if(k==='gate'){
  for(const s of [-1,1]){
   stubs(b,s*7,s<0?2.2:3.3,0);
   b.beam(0x534b44,[s*7,2,0],[s*(7.8+r()),.36,-2.1],.21,.24,2);
  }
  return;
 }
 if(k==='water'||k==='wind'){
  for(const s of [-1,1]){stubs(b,s*1.5,s<0?2.65:1.5,1.05*s);b.beam(0x645951,[s*1.5,.3,-1],[s*.67,2.72,1],.13,.17);}
  rubble(b,r,12);return;
 }
 const home=k==='repair';
 wall(b,r,-3.31,-2.18,7.5,t=>1.52+2.91*t+1.5*Math.sin(t*7+x));
 wall(b,r,-3.46,-1.74,4.8,t=>1.1+(1-t)*3.16,false);
 wall(b,r,3.39,-1.74,4.8,t=>.6+(1-t)*3.22,false);
 if(home){
  crypt(b);wall(b,r,-3.35,2.05,1.9,t=>3.81-.92*t);
  wall(b,r,2.01,2.05,1.65,t=>2.7+t);
 }else{
  wall(b,r,-3.15,2.22,2.61,t=>1.02+2.37*t);
  stubs(b,2.82,2.9,2.08);
  b.beam(0x514c46,[2.73,2.86,2.07],[1.09,.34,-1.28],.23,.30,2);
  // Window surrounds with no panes or light.
  const z0=-2.41;b.box(soot,.76,2.36,z0,1.35,1.49,.08,0,0,0,3);
  b.box(dust,.76,1.57,z0-.08,1.59,.14,.24,0,0,0,3);
 }
 rubble(b,r,24);fern(b,2.6,1.02,r);fern(b,-2.9,1.93,r);
}
export function hiddenPostShell(b){
 const x=4.6,z=-4.5,r=rng(1385);b.at(x,heightAt(x,z),z);
 // Low foundation, tall surviving east return, and a bitten-off arcade: never a roof over the whole road.
 wall(b,r,1.38,-1.22,3.39,t=>1.9+1.9*t,false,.78);
 wall(b,r,-1.16,1.82,3.05,t=>t<.4?2.69:3.56,true,.77);
 b.beam(0x544e42,[-1.25,2.26,2.12],[1.52,3.08,1.88],.18,.22,2);
 stubs(b,1.50,4.52,-1.15);
 b.beam(0x514738,[1.49,4.52,-1.13],[-.97,4.19,-.30],.21,.32,2);
 fern(b,-1.33,1.54,r);fern(b,1.79,-1.39,r);
 b.at();
}
export function oldHighStreet(b){
 const r=rng(248899),pavers=[0x94877a,0xa59885,0x8d857b,0x9e8d7a,0xad9e88,0x8b8275];
 const pt=(x,z,off)=>[x,heightAt(x,z)+off,z];
 b.at();
 // Broken gutters and pieces of the buried stone street reappear through silt.
 // Each stone follows the field height: this decoration never changes traction or blocks travel.
 for(let row=0;row<36;row++){const z=8-row*1.17;
  for(let c=-3;c<=3;c++){
   const x=c*1.42+(row%2?.68:0),edge=Math.abs(x);
   if(r()>(edge>2.5?.70:.22)+.17*Math.sin(row*.67+c*.27))continue;
   const a=x+.065*r(),d=z+r()*.12,w=1.11+.23*r(),l=.91+.17*r(),clip=.12+.21*r();
   b.face(pavers[(r()*6)|0],3,pt(a,d,.04),pt(a,d+l-clip,.04),pt(a+clip,d+l,.04),pt(a+w,d+l-.035,.04),pt(a+w-.035,d+.075,.04));
  }
 }
 for(let row=0;row<32;row++){
  for(const side of [-1,1]){
   if(r()<.47)continue;const x=side*(5.2+.08*Math.sin(row*.25)),z=7-row*1.42;
   b.box(pavers[row%6],x,heightAt(x,z)+.045,z,.28,.14,1.31,.012,r()*.12-.06,r()*.09,3);
   if(r()<.37){b.at(x,heightAt(x,z)+.02,z);fern(b,-.22*side,0,r);b.at();}
  }
 }
}
