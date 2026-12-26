import {saltLighter,saltGlint} from './salt-lighter.js';
import {relayStop} from './relay-art.js';
import {createRareAura} from './rare-aura.js';
import * as T from './vendor/three.module.min.js';
import {starterPlot} from './refuge-site.js';
import {ruinedPlot,hiddenPostShell,oldHighStreet} from './ruined-quarter.js';import {outskirtsArt} from './outskirts-art.js';
import {hearth} from './hearth.js';
import {Batch} from './geometry.js';
import {heightAt,rng,structures,dressing,fieldGarage,TAU} from './world.js';

const iron=0x59493e,lead=0x585b55,wood=0x826042,wood2=0xb48556,rust=0x9e4b31,zinc=0x929184,dark=0x292727,
  ochre=0xe3a461,glass=0xffb24e,blue=0x528185,cream=0xdbc6a4,red=0xbd4d29;
function wire(b,a,c,slack,flags=false){
  let prev=a;
  for(let i=1;i<=12;i++){
    const t=i/12,x=a[0]+(c[0]-a[0])*t,z=a[2]+(c[2]-a[2])*t;
    const p=[x,a[1]+(c[1]-a[1])*t-slack*4*t*(1-t),z];
    b.beam(dark,prev,p,.025,.025,3);
    if(flags&&i>1&&i<12)b.face([ochre,blue,rust,cream,red][i%5],3,prev,p,[x-.49,p[1]-.53,z+.2+.3*Math.sin(i)]);
    prev=p;
  }
}
function brace(b,x,z,w,h,c=iron){
  b.beam(c,[x-w/2,.12,z],[x+w/2,h,z],.12,.105);
  b.beam(c,[x+w/2,.12,z+.07],[x-w/2,h,z+.07],.121,.105);
}
function pane(b,x,y,z,w,h,lit=true){
  b.box(dark,x,y,z,w+.24,h+.26,.14);
  b.box(lit?glass:0x524d41,x,y,z+.08,w,h,.069,0,0,0,lit?4:3);
  for(let i=0;i<3;i++)b.box(iron,x+(i-1)*w*.34,y,z+.13,.049,h+.1,.08);
  b.box(wood,x,y,z+.15,w+.19,.056,.12,0,0,0,2);
  b.box(wood2,x,y-h*.5-.16,z+.24,w+.48,.13,.47,0,0,0,2);
}
function batteredRoof(b,w,z,y,d,angle,color,detail){
  // Only the far shore workshop uses discarded blue-and-linen sailcloth.
  // Recut the existing awning pieces. The support and footprint stay put.
  const coastCloth=b.base.elements[12]===336&&b.base.elements[14]===-303;
  if(coastCloth){angle=.225;color=0x8f795d;}
  b.box(dark,0,y-.135,z,w,.25,d,angle);
  b.box(color,0,y+.013,z,w+.06,.15,d+.05,angle,0,0,coastCloth?3:1);
  if(detail){
    const count=Math.ceil(w/.34);
    for(let i=0;i<count;i++){
      const dye=coastCloth?(Math.floor(i/3)%2?0x658c8d:(i<3?0xab8c6a:0xddd2b6)):i%4?color:zinc;
      b.box(dye,-w*.5+(i+.5)*w/count,y+.107,z,coastCloth?w/count*.998:.041,.078,d-.02,angle,0,0,coastCloth?3:1);
    }
    for(let i=0;i<4;i++)b.box((coastCloth?[0xb7a789,0xbcb496,0x6c8d88,0x9e6f4b]:[rust,lead,wood,zinc])[i],(i-1.3)*w*.21,y+.163+.21*Math.sin(i)*Math.sin(angle),z-.25*Math.sin(i),.8,.036,d*.53,angle,i*.018,0,coastCloth?3:1);
  }
}
function house(b,kind,rand,detail,hearthAnnex=false){
  const repair=kind==='repair'||kind==='mill',salt=kind==='salt',steam=kind==='steam';
  const homeCanteen=kind==='shack'&&b.base.elements[12]===13&&b.base.elements[14]===5;
  const h=repair?4.73:3.6,w=repair?8.6:7.4,d=repair?6.2:5.63;
  const base=salt?1.07:.23,front=d*.5;
  const siding=hearthAnnex?0x9c8574:repair?0x87543d:salt?0x6c9891:steam?0x965844:rand()>.5?0xc3ae89:0x9c7657;
  const roof=hearthAnnex?0x487475:repair?0x517879:salt?0xae704c:0x8f5441;
  const f=(x,y,z,c=wood)=>b.box(c,x,y,z,.2,h+base+1.43,.21,0,0,0,2);
  b.box(hearthAnnex?0x63524c:0x594e46,0,base-.41,0,w+.21,.91,d+.16);
  b.box(siding,0,base+h*.48,0,w,h,d);
  for(const side of [-1,1]){
    f(side*w*.49,(h+base)*.44,front);f(side*w*.49,(h+base)*.44,-front);
    b.box(iron,side*w*.5,base+.32,0,.14,.68,d+.1);
    b.box(dark,side*w*.51,base+h*.63,.34,.15,1.23,d*.46);
    b.box(glass,side*(w*.51+.08),base+h*.63,.34,.076,.93,d*.435,0,0,0,4);
    if(detail){
      for(let i=0;i<5;i++)b.box(wood,side*(w*.51+.125),base+h*.63,-.65+.5*i,.09,1.29,.067,0,0,0,2);
      for(let i=0;i<9;i++)b.box(iron,side*(w*.5+.02),base+.91,-d*.47+i*.67,.068,1.79,.061);
    }
  }
  const peak=h+base+.86+(hearthAnnex?.32:0);
  for(const side of [-1,1]){
    b.face(siding,1,[-w*.5,h+base-.32,side*front],[w*.5,h+base-.32,side*front],[.5,peak,side*front]);
    b.box(iron,0,base+h-.29,side*front,w+.23,.25,.21);
  }
  for(const side of [-1,1]){
    const span=w*.5+.64;
    b.box(dark,side*w*.25,peak-.54,0,span,.28,d+1,0,0,-side*.275);
    b.box(steam?0xbac7ce:roof,side*w*.25,peak-.43,0,span,.17,d+1.09,0,0,-side*.275);
    if(detail)for(let i=0;i<15;i++)b.box(i%7?roof:rust,side*w*.25,peak-.32,-d*.52+i*(d+1)/15,span,.062,.064,0,0,-side*.275);
  }
  b.box(zinc,0,peak+.13,0,.3,.19,d+1.1);
  b.box(dark,-.86,base+1.47,front+.06,repair?3.85:1.32,3,.22);
  if(repair){
    b.box(0x3b2921,-.86,base+.05,front+.54,3.95,.15,2.1);
    b.box(0x926241,-.86,base+.72,front+.17,3.58,.16,.22);
    if(kind==='repair')oldForgeDoor(b,front,base);
    else for(let i=0;i<6;i++)b.box(i%2?iron:wood2,-2.33+i*.57,base+2.01,front+.207,.078,.58+rand()*.73,.11);
    b.box(glass,-.87,base+2.77,front+.25,2.98,.14,.15,0,0,0,4);
    b.box(blue,-.89,base+3.54,front+.14,3.96,.86,.22);
    for(let i=0;i<3;i++)b.box(cream,-2.36+i*.53,base+3.54,front+.28,.22,.8,.07,0,0,-.47);
  }else{
    b.box(blue,-.82,base+1.25,front+.19,1.25,2.53,.16);
    b.box(iron,-.83,base+1.93,front+.29,.86,.45,.088);
    b.box(ochre,-.34,base+1.12,front+.36,.11,.09,.15);
    if(hearthAnnex)pane(b,-.24,base+3.87,front+.07,1.65,.92,true);
    else pane(b,-2.33,base+1.86,front+.07,1.03,.96,true);
  }
  // The old storehouse still has cut stone below the patched tin. Reuse
  // its street-facing lamp high in the gable; the low windows stay lit.
  pane(b,w*.268,base+1.94,front+.07,repair?2.04:1.73,1.2);
  const over=front+1.04;
  batteredRoof(b,w+.58,over,h+base-1.04,2.17,.165,repair?0xad5d39:hearthAnnex?0x8c5744:roof,detail);
  for(const s of [-1,1]){
    b.box(wood,s*(w*.5-.23),1.24+base,front+1.95,.17,h+1.7,.18,0,0,0,2);
    b.beam(wood2,[s*(w*.5-.22),h+base-1.93,front+1.96],[s*(w*.5-1.23),h+base-1.36,front+1.96],.136,.14,2);
  }
  b.box(iron,0,base+h-1.3,front+2,w+.18,.19,.21);
  b.cyl(iron,w*.29,peak+.17,-.71,.27,3.59);
  b.cyl(zinc,w*.29,peak+1.87,-.71,.38,.29);
  if(detail){
    for(let i=0;i<7;i++){
      if(homeCanteen&&i>0)continue;
      if(hearthAnnex){
        const x=[-3.14,-2.17,-3.1,-3.18,.76,2.77,3.12][i];
        const y=[.31,.38,.88,1.39,.32,.34,.91][i];
        b.box([0xaa937d,0x776659,0x917567,0x887566][i%4],x,base+y,front+.084,.82,.5,.19,0,0,i===3?-.14:0,3);
      }else b.box(wood,-w*.45+i*.97,base+.26,front+.15,.83,.51,.17,0,0,0,2);
    }
    if(!salt)for(let i=0;i<3;i++)b.box(wood2,-.5,.085-i*.08,front+2.45+i*.36,2.4,.16,.43,0,0,0,2);
    if(salt)for(let i=0;i<5;i++)b.box(wood2,-.5,.89-i*.18,front+2.02+i*.39,2.4,.19,.46,0,0,0,2);
    if(homeCanteen)teaStation(b,front);
    else if(salt&&b.base.elements[12]===336&&b.base.elements[14]===-303){
      // The shore workers dry and sort the coarse salt outside the hut.
      // Recut the four porch crates into one used tray in the same batch.
      const x=2.30,z=front+1.08;
      for(const j of [-.86,.86])b.box(wood2,x+j,.65,z,.25,1.44,.75,0,0,j*-.05,2);
      b.box(0x67503d,x,1.40,z,2.21,.24,1.05,0,0,-.02,2);
      for(const [u,v,rise] of [[-.44,.15,.31],[.43,-.15,.25]]){
        const saltFoot=(i)=>[x+u+.48*Math.cos(i*TAU/6),1.516,z+v+.34*Math.sin(i*TAU/6)];
        for(let i=0;i<6;i++)b.face([0xeee2c4,0xd9c8a4,0xc8b68d][(i+1)%3],3,
          [x+u-.12,1.516+rise,z+v-.03],saltFoot(i+1),saltFoot(i));
      }
    }else for(let i=0;i<4;i++){
      const x=w*.43-.27*i;
      b.box([red,lead,cream,wood][i],x,base+.39,front+1.24,.33,.67,.51,.17,0,-.11*i);
    }
    if(repair)wire(b,[-w*.54,h+base-.76,front+2.17],[w*.53,h+base-.76,front+2.17],.46,true);
  }
}

// The surviving forge uses two mismatched sheet-metal leaves instead of
// six evenly spaced hanging sticks. Amber transom, threshold and collision stay.
function oldForgeDoor(b,front,base){
  const z=front+.33;
  b.box(0x587471,-1.974,base+1.41,z,1.62,2.57,.16,0,-.018,0,1);
  b.box(0x8e644c,.568,base+1.38,z+.034,.925,2.53,.148,0,.041,-.034,1);
  b.beam(0x746858,[-2.70,base+.32,z+.099],[-1.23,base+2.45,z+.11],.137,.10);
  b.beam(0x776753,[.14,base+.62,z+.135],[1.01,base+2.29,z+.12],.099,.087);
  b.box(0x82684f,-1.283,base+1.43,z+.123,.14,.53,.14,0,0,.036,1);
  b.box(0xb39a73,.336,base+1.32,z+.141,.28,.105,.11,0,0,-.13,1);
}

// The residents fitted a salvaged hot-water urn into the old sheltered porch.
// Same box/cylinder batch and triangle allotment as its ten loose crates/boards.
function teaStation(b,front){
  const x=1.81,z=front+.65,y=1.02;
  b.box(wood2,x,y,z,2.17,.14,.86,0,0,0,2);
  for(const d of [-.78,.78])b.box(0x685648,x+d,.445,z,.26,1.01,.63,0,0,0,2);
  b.cyl(0x96704d,x+.34,y+.568,z-.055,.385,.985,8,0,0,0,1);
  b.cyl(0xc8a477,x+.34,y+1.08,z-.055,.415,.135,5,0,.23,0,1);
  b.beam(0x584a39,[x+.34,y+.338,z+.285],[x+.36,y+.258,z+.47],.119,.105);
  b.cyl(0xdcc9a7,x-.53,y+.21,z+.201,.144,.28,4,0,.4,0,3);
  const u=x-.38,v=x-.95;
  b.face(0x668d87,3,[v,y+.074,z-.17],[v,y+.074,z+.432],[u,y+.074,z+.432],[u,y+.074,z-.17]);
  b.face(0x557a74,3,[v,y-.36,z+.472],[u,y-.32,z+.449],[u,y+.074,z+.432],[v,y+.074,z+.432]);
}

// One old water tower became the mill's sign. Everything is baked in the
// existing town batch; the split cedar cap and cut-out plate need no texture.
function sawmillCrown(b){
  const pitch=(i,r,y)=>[r*Math.cos(i*TAU/8),y,r*Math.sin(i*TAU/8)];
  for(let i=0;i<8;i++){
    const e=pitch(i,2.72,10.39),f=pitch(i+1,2.72,10.39);
    const a=pitch(i,.32,12.66),c=pitch(i+1,.32,12.66);
    b.face([0x25665f,0x275956,0x457976,0x34685f][i%4],1,e,a,c,f);
    b.beam(0xbe8550,e,f,.15,.16,2);
    b.beam(0x825031,e,a,.103,.11,2);
  }
  b.cyl(iron,0,12.62,0,.40,.19,8);
  b.cyl(ochre,0,12.89,0,.117,.47,8);
  // Fixed mill emblem facing the eastern road. The brass teeth are relief,
  // not a second rotor. A tiny amber lamp reads after lights-out.
  const p=(i,r,x)=>[x,8.23+r*Math.cos(i*TAU/18),r*Math.sin(i*TAU/18)];
  b.cyl(0x1f2926,2.16,8.23,0,1.94,.18,18,0,0,Math.PI/2);
  for(let i=0;i<18;i++){
    b.face(0xd99543,1,p(i,1.78,2.28),p(i+1,1.78,2.28),p(i+1,1.50,2.28),p(i,1.50,2.28));
    b.face(0xe7b662,1,p(i,1.59,2.31),p(i+.26,1.94,2.31),p(i+.97,1.59,2.31));
    b.face(0x0c3837,1,[2.34,8.23,0],p(i,1.51,2.34),p(i+1,1.51,2.34));
  }
  const stamp=(y,z)=>[2.38,y,z];
  b.face(0xffdfa0,2,stamp(8.46,-.58),stamp(8.46,.58),stamp(9.50,0));
  for(let i=1;i<3;i++){
    const y=8.46-i*.43,t=.58+i*.25,h=t*.52;
    b.face(0xffdfa0,2,stamp(y,-t),stamp(y,t),stamp(y+.43,h),stamp(y+.43,-h));
  }
  b.face(0xffdfa0,2,stamp(7.14,-.16),stamp(7.14,.16),stamp(7.6,.16),stamp(7.6,-.16));
  b.beam(iron,[1.74,10.41,0],[2.95,10.41,0],.12);
  b.cyl(iron,2.9,10.27,0,.29,.11,8);
  b.cyl(glass,2.9,10.16,0,.19,.14,8,0,0,0,4);
}
// Fresh drag from the east log pile through the shoulder to the saw shed.
// Surface-only scars, bark and shavings. The mill already owns this batch.
function timberDrag(b){
  const rand=rng(1617);
  const ground=(x,z,dy)=>[x,heightAt(x,z)+dy,z];
  const way=[[-319.4,-327.8],[-317.6,-325.8],[-317,-323.5],[-317.4,-321.5],
    [-319,-319.6],[-321,-318.8],[-324,-318.1],[-327,-317.6],[-330,-317.2],
    [-333,-317.1],[-335.3,-317.3],[-337.7,-317.6],[-340,-318.6],[-342.1,-320],[-344.6,-321.6]];
  const bark=[0x65442b,0x83542c,0xab6d38,0xcd8f46,0xe9bd76,0xd9a05f];
  for(let i=1;i<way.length;i++){
    const [x,z]=way[i-1],[u,v]=way[i],a=Math.atan2(v-z,u-x),l=Math.hypot(u-x,v-z);
    const c=Math.cos(a),s=Math.sin(a);
    const point=(f,t,h)=>ground(x+l*f*c-t*s,z+l*f*s+t*c,h);
    // Uneven scratches, not a continuous lane that could pass for route guidance.
    for(const lane of [-.52,.57]){
      for(let j=0;j<3;j++){
        const t=lane+(rand()-.5)*.43,q=.023+.066*rand();
        const f=.41*rand(),end=f+.19+.35*rand(),h=.012+j*.003;
        b.face(j===1?0xad8657:0x82613e,2,point(f,t,h),
          point((f+end)*.5,t+q,h),point(end,t+(rand()-.5)*.2,h));
      }
    }
    const n=i<6||i>=12?14:9;
    for(let j=0;j<n;j++){
      const f=rand(),t=(rand()-.5)*(j%3?2.55:3.53),q=.031+rand()*.083;
      const len=(.095+rand()*.36)/l,slant=(rand()-.5)*.37;
      const h=.022+(j%4)*.003;
      b.face(bark[Math.floor(rand()*bark.length)],2,point(f,t,h),point(f+len*.8,t+q+slant,h+.013),
        point(f+len,t+slant,h),point(f+len*.28,t-.88*q+.2*slant,h));
    }
  }
}
function dryTank(b){
  // At ミズトウ the near tank has split. Keep the legs, footprint and original
  // batch; inside the missing panel are two metal ribs and the old standpipe.
  const a=-.29,c=Math.cos(a),s=Math.sin(a),n=16;
  const rim=[2.08,2.11,2.06,1.88,1.96,1.68,.95,1.71,1.25,-.56,-.92,-.72,-.42,1.25,2.06,2.08];
  const face=(i,y,r=2.02)=>{
    const w=i*TAU/n,x=r*Math.cos(w);
    return [c*x-s*y,8.17+s*x+c*y,r*Math.sin(w)];
  };
  const band=(i,y,h,col,r=2.10)=>b.face(col,1,face(i,y,r),face(i+1,y,r),face(i+1,y+h,r),face(i,y+h,r));
  b.cyl(iron,-Math.sin(a)*-2.05,8.17+Math.cos(a)*-2.05,0,2.09,.25,n,0,0,a);
  for(let i=0;i<n;i++){
    const j=(i+1)%n,tone=[0x7e6459,0x8c6654,0x6b6260,0x987056][i%4];
    b.face(tone,1,face(i,-1.96),face(j,-1.96),face(j,rim[j]),face(i,rim[i]));
    band(i,-1.87,.12,iron);
    band(i,-1.23,.19,i%3?lead:0xa18062);
    if(rim[i]>.15&&rim[j]>.15){
      band(i,-.18,.21,i%3?0x9c8a71:rust);
      b.beam(lead,face(i,rim[i],2.06),face(j,rim[j],2.06),.066,.085);
    }
  }
  for(const i of [8,12]){
    b.beam(iron,face(i,-1.83,1.96),face(i,rim[i]+.075,2.02),.139,.14);
  }
  b.beam(lead,face(8,-.58,1.87),face(12,-.96,1.91),.082,.129);
  b.beam(0x574943,face(7,1.25,1.84),face(12,-.74,1.73),.103,.122);
  b.beam(0x52716f,[.2,6.18,-.36],[.43,10.24,-.27],.21,.21,1,7);
  b.beam(iron,[.42,10.25,-.28],[.05,10.72,-.71],.14,.15,1,7);
  // The bent roof has not been rebuilt: a crescent still catches the sun.
  for(const i of [0,1,2,3,4,5,14,15]){
    const j=(i+1)%n;
    b.face([lead,0x858273,rust][i%3],1,face(i,rim[i]+.06),face(j,rim[j]+.06),
      face(j,rim[j]+.13,1.27),face(i,rim[i]+.17,1.25));
  }
}
// A boiler salvaged from the old line now stores hot water above the town.
// Reuses the original 448 triangles and platform; not another light or prop.
function hearthReservoir(b){
  const y=8.05,R=1.83,A=Math.PI/2,N=14;
  const green=0x6b8678,brown=0x8e6552;
  const draw=(c,x,r,span)=>b.cyl(c,x,y,0,r,span,N,0,0,A);
  draw(green,0,R,4.45);
  for(const [x,c,w] of [[-1.58,brown,.21],[.0,0xaf946f,.37],[1.58,iron,.20]])draw(c,x,R+.074,w);
  // Share cap rings and tips instead of duplicating all vertices in every face.
  const pos=[],idx=[];
  for(const s of [-1,1]){
    const o=pos.length/3;
    b.box(iron,s*1.48,6.33,0,.51,.52,2.65);
    for(const [x,r] of [[2.22,R],[2.66,1.50],[2.92,.79]]){
      for(let i=0;i<N;i++){
        const q=i*TAU/N;pos.push(s*x,r*Math.sin(q),r*Math.cos(q));
      }
    }
    pos.push(s*2.98,0,0);
    const face=(a,c,d)=>idx.push(o+a,o+(s<0?c:d),o+(s<0?d:c));
    for(let i=0;i<N;i++){
      const j=(i+1)%N;
      face(i,j,N+j);face(i,N+j,N+i);
      face(N+i,N+j,2*N+j);face(N+i,2*N+j,2*N+i);
      face(2*N+i,2*N+j,3*N);
    }
  }
  const ends=new T.BufferGeometry();
  ends.setAttribute('position',new T.Float32BufferAttribute(pos,3));ends.setIndex(idx);
  ends.computeVertexNormals();b.primitive(ends,0x64736b,0,y,0,1,1,1);
  b.beam(brown,[1.64,7.26,1.58],[1.64,7.26,2],.34,.34,1,6);
  b.beam(blue,[1.64,7.28,1.97],[1.64,6.36,1.97],.31,.31,1,6);
  b.box(iron,1.64,7.26,1.94,.41,.24,.29);
}
function tower(b,broken,detail,mill=false,isDryTank=false,isHome=false){
  for(const i of [-1,1])for(const j of [-1,1]){
    if(broken&&i*j<0)continue;
    b.beam(iron,[i*1.72,-1.6,j*1.72],[i*1.43,6.62,j*1.43],.3,.29);
  }
  for(const s of [-1,1]){
    brace(b,0,1.6*s,3.17,5.95);
    b.beam(rust,[1.58*s,.2,-1.58],[1.58*s,5.87,1.58],.21);
    b.beam(rust,[1.58*s,.2,1.58],[1.58*s,5.87,-1.58],.19);
  }
  b.box(iron,0,6,0,4.52,.32,4.51);
  const a=broken?-.29:0;
  if(isDryTank){
    // Turn the existing tear toward the southern approach. The intact
    // tower legs, old intake and collision still occupy the same spots.
    const frame=b.base.clone();
    b.base.multiply(new T.Matrix4().makeRotationY(Math.PI*.82));
    dryTank(b);
    b.base.copy(frame);
  }
  else if(isHome)hearthReservoir(b);
  else{
    b.cyl(broken?0x786459:mill?0x317a71:0xa4694c,0,8.17,0,2.03,4.3,16,0,0,a);
    for(let i=-2;i<=2;i++)b.cyl(i===0?(mill?0xb4783c:cream):iron,-Math.sin(a)*i,8.17+Math.cos(a)*i,0,2.11,i===0?.48:.131,16,0,0,a);
    b.cyl(lead,-Math.sin(a)*2.28,8.17+Math.cos(a)*2.28,0,2.18,.24,16,0,0,a);
  }
  if(mill)sawmillCrown(b);
  if(detail){
    for(let i=0;i<18;i++)b.box(zinc,1.95,i*.36,1.91,.76,.057,.098);
    for(const x of [1.61,2.29])b.box(iron,x,3.34,1.91,.075,7.2,.077);
    b.cyl(blue,-2.04,3.56,-1.34,.18,8.64,8);
    b.cyl(rust,-1.1,7.67,-1.34,.21,2.31,8,0,0,Math.PI*.5);
  }
}
function rotor(b){
  b.cyl(iron,0,0,0,.312,.69,10,Math.PI*.5);
  for(let i=0;i<11;i++){
    const a=i*TAU/11,c=Math.cos(a),s=Math.sin(a);
    const point=(r,t,z)=>[r*c-t*s,r*s+t*c,z];
    b.beam(lead,[0,0,0],point(2.33,0,0),.057,.05);
    b.face(i%4?0xb5aa8f:rust,1,point(.93,-.12,.03),point(2.86,-.29,.19),point(2.82,.63,-.11),point(.97,.19,-.04));
  }
}
function truss(b,kind){
  const h=kind==='wind'?9.39:11.4;
  for(const x of [-1,1])for(const z of [-1,1])b.beam(iron,[x*1.67,-1.55,z*1.33],[x*.42,h,z*.43],.18);
  for(let i=0;i<=4;i++){
    const w=1.52-i*.23,y=i*h/5;
    b.box(rust,0,y,0,w*2,.13,w*1.69);
    for(const s of [-1,1]){
      b.beam(lead,[s*w,y,w*.81],[-s*(w-.24),y+h/5,(w-.24)*.81],.107);
      b.beam(iron,[w,y,s*w*.81],[w-.24,y+h/5,-s*(w-.24)*.81],.103);
    }
  }
  if(kind==='wind'){
    b.box(zinc,0,h,0,.91,.85,2.03);b.box(rust,0,h+.28,-1.66,.1,1.5,2.51);
  }else{
    b.box(lead,0,h-.35,0,6,.21,.32,0,0,.15);
    b.box(rust,0,h-2.16,0,4.7,.21,.31,0,0,.14);
    b.face(0xf77c29,3,[-2.87,h-.78,.14],[-1.27,h-.5,.14],[-1.07,h-4.6,.71],[-2.53,h-5.1,.72]);
    b.box(glass,-2.6,h-.71,.2,.17,.22,.19,0,0,0,4);
  }
}

// One surviving stone arch identifies the old covered quay. The store's
// timber shutters collapsed into the opening: not a passable doorway.
function saltQuay(b,rand){
  const block=[0x9b8170,0x8b7364,0xb79072,0x9b8978,0x81908a],cent=-.19,r=2.12,base=1.78;
  for(const side of [-1,1]){
    const x=cent+side*2.52;
    for(let j=0;j<4;j++)
      b.box(block[(j+(side<0?2:0))%block.length],x,.20+j*.49,0,.99+(j===0?.25:0),.47,.99,0,0,(j===3&&side>0?.07:0),3);
    b.box(side<0?0x646a61:0x7d7667,x,.94,.52,1.04,.25,.075,0,0,0,3);
    b.box(block[side<0?1:2],x+.68*side,.82,-.13,.83,1.73,.65,0,0,-.06*side,3);
  }
  for(let k=0;k<12;k++){
    const a=(k+.5)*Math.PI/12;
    const x=cent+Math.cos(a)*r,y=base+Math.sin(a)*r;
    b.box(block[k%5],x,y,.025+(k===9?-.017:0),.66,2*r*Math.tan(Math.PI/24)*.986,1,0,0,a,3);
  }
  b.box(0xb19072,-2.4,2.25,-.45,1.15,.46,.46,0,0,-.07,3);
  b.box(0x816757,-2.56,2.66,-.48,.68,.35,.42,0,0,-.12,3);
  // Salt bleached the quay planks before the roof came down.
  b.beam(iron,[-2.69,2.64,-.58],[-.49,3.27,-.58],.18,.29);
  b.beam(0x826b52,[-1.97,.42,.20],[1.70,1.63,-.10],.15,.26,2);
  for(let i=0;i<4;i++){
    b.box([0x635348,0x775c43,0x95735a,0x847364][i],-1.26+i*.79,.62+i*.085,-.155,.67,1.24,.15,-.31,.08,-.07+i*.13,2);
  }
  for(let i=0;i<8;i++){
    const x=(i%2?1:-1)*(.98+rand()*2.3),z=.58+rand()*.84;
    b.box(block[i%5],x,.10+rand()*.17,z,.28+rand()*.58,.21+rand()*.25,.31+rand()*.37,
      rand()*.28,rand()*1.23,rand()*.28,3);
  }
}
function ruin(b,kind,rand,fine){
  const steel=0x584f4a,wall=[0x98735a,0xbe9571,0xaf8d70,0xa06d51];
  for(const x of [-3.4,3.4]){
    const h=x<0?4.9:3.45;
    b.box(steel,x,h*.41,0,.43,h*1.23,.45,.09);
    for(let k=0;k<3;k++)b.box(iron,x+.036*k,h+.09*k,.095,.042,.58+rand()*.75,.042,.07,0,(rand()-.5)*.63);
    b.box(wall[x>0?0:2],x*.98,h*.12,-1.34,.44,h*.62,3.47,.03);
    b.beam(steel,[x,h-.18,0],[x-.32,h*.49,-3.1],.24);
    b.box(steel,x,.5,-2.61,.38,3.17,.42);
  }
  b.box(wall[1],0,.23,.07,6.75,2.14,.41);
  b.box(wall[2],-2.28,2.29,.08,1.92,4.33,.4,-.026);
  b.box(wall[3],.31,2.78,.13,.56,3.45,.35);
  b.box(wall[0],-.79,4.27,.15,4.83,.53,.52,-.05,0,-.126);
  b.box(iron,-.69,4.71,.09,6.03,.12,.67,.02,0,-.126);
  b.beam(steel,[.4,4.31,.2],[4.6,.27,1.59],.21);
  b.box(rust,2,1.17,1,3.48,.16,1.67,-.66,.33,-.63);
  if(fine)for(let i=0;i<19;i++){
    const x=(rand()-.5)*8,z=(rand()-.35)*5;
    b.box(wall[i%4],x,rand()*.5-.04,z,.23+rand()*1.54,.23+rand()*.5,.2+rand()*.52,(rand()-.5)*1.5,rand()*3,(rand()-.5)*1.2);
  }
}
// One broken water intake at the edge of ミズトウ, facing the coast approach.
function failedIntake(b,rand){
  const N=16,cy=2.23,R=1.95,r=1.52;
  const oxide=0x589183,metal=0x547172,dark=0x3b4540,brass=0x9c7650;
  const masonry=[0x947664,0xa08d78,0x7e6a60,0xab937e];
  for(const side of [-1,1]){
    for(let i=0;i<4;i++){
      const y=.36+.59*i,w=1.29-i*.156,dx=side*(1.94+.54*w);
      b.box(masonry[i],dx,y,-.07,w,.57,2.56-.19*i,0,side*.034,.018*side,3);
    }
    b.box(iron,side*1.71,.43,1.09,.46,.66,.47,0,0,.18*side);
    b.beam(iron,[side*2.71,.22,1.37],[side*1.94,1.64,1.25],.19,.26);
  }
  const ring=(i,o,z)=>[Math.sin(i*TAU/N)*o,cy+Math.cos(i*TAU/N)*o,z];
  for(let i=0;i<N;i++){
    const j=(i+1)%N,col=i%3?metal:oxide;
    const a=ring(i,R,1.42),n=ring(j,R,1.42),c=ring(i,r,1.42),d=ring(j,r,1.42);
    const i0=ring(i,r,-.82),j0=ring(j,r,-.82);
    b.face(col,1,a,n,ring(j,R,-1.13),ring(i,R,-1.13));
    b.face(i%6===2?brass:oxide,1,a,c,d,n);
    b.face(dark,1,c,i0,j0,d);
    b.face(0x4b4840,3,i0,[0,cy,-.82],j0); // Silt has blocked the old outlet.
    if(i%2===1){
      const t=ring(i,(R+r)/2,1.47);
      b.box(brass,...t,.125,.125,.13,0,0,i*TAU/N,1);
    }
  }
  b.beam(iron,[-.68,.43,1.55],[1.64,1.06,1.45],.17,.24);
  for(let i=0;i<9;i++){
    const side=i%2?-1:1,x=side*(1.75+rand()*1.57),z=.91+rand()*.47;
    b.box(masonry[i%4],x,.12+rand()*.11,z,.31+rand()*.53,.31,.39,rand()*.27,rand()*1.3,.19*side,3);
  }
}
// A stranded freight bogie and a few exposed rails at the relay branch.
// Reuses the old debris site: it is a glimpse of the buried railway, not a crossing.
function deadRailBed(b){
  const wood=0x6b5243,rail=0x765449,steel=0x546762,ash=0x403d36;
  for(let i=0;i<6;i++)b.box(i===1?0x8e6e52:wood,-2.95+i*1.04,.12,.19,.24,.23,2.27,.017*i,0,0,2);
  for(const v of [-.64,1.02]){
    b.beam(rail,[-3.27,.26,v],[.62,.29,v],.13,.15,1);
    b.beam(0x80604e,[.62,.29,v],[3.06,.41,v+(v<0?-.28:.22)],.136,.145,1);
  }
  const baked=b.base.clone(),skew=new T.Matrix4().makeRotationZ(.34);
  b.base.multiply(skew);
  for(const side of [-1,1]){
    const z=.22+.88*side;
    b.box(steel,-.02,1.79,z,5.66,.4,.25,0,0,.064,1);
    b.beam(0x706652,[-2.51,1.97,z],[2.21,2.67,z-.054],.147,.105);
  }
  b.box(rail,-.22,2.05,.22,1.5,.25,2.1,0,0,-.125,1);
  for(const x of [-1.32,1.52]){
    b.beam(ash,[x,.96,-.77],[x,.96,1.26],.15,.15,1,6);
    for(const a of [-.72,1.23])b.cyl(ash,x,.96,a,.805,.265,10,Math.PI*.5,0,0,1);
    b.cyl(0x8f6852,x,.96,1.385,.64,.087,6,Math.PI*.5,0,0,1);
  }
  b.base.copy(baked);
  b.box(0x886d59,2.64,.25,-1.26,1.1,.44,.49,.08,.2,.13,3);
  b.box(0x635045,-2.89,.39,1.11,.70,.52,.67,-.15,.19,-.13,3);
  b.box(0x77695b,2.79,.67,.58,.16,1.21,.45,.06,.26,-.21,1);
}
// A retired track maintenance plate and two nearly buried sleepers. This
// is roadside scenery, not an interaction, live arrow, or collision proxy.
function railWaymark(b){
  const oak=0x584230,crack=0x45362b,metal=0x594a3c,blue=0x30536a;
  for(const [x,z,len,lean] of [[-.61,-.58,1.45,.38],[-.34,-1.32,1.16,.59]]){
    b.box(oak,x,.02,z,len,.16,.23,.025,lean,-.03,2);
    b.box(crack,x+.04,.099,z+.026,len*.68,.007,.044,0,lean,0,2);
  }
  b.box(metal,.28,.36,0,.09,.81,.095,.032,0,-.095,1);
  const chip=[[-.25,.49],[.70,.49],[.70,.81],[.52,.92],[-.25,.88]];
  const plank=(t,z,p)=>b.face(t,1,...p.map(([x,y])=>[x,y,z]));
  plank(metal,-.009,[...chip].reverse());
  plank(metal,.039,chip);
  plank(blue,.047,[[-.201,.526],[.645,.527],[.654,.785],[.50,.878],[-.197,.843]]);
  plank(0x806c50,.05,[[.48,.872],[.56,.84],[.505,.813],[.451,.851]]);
  b.box(0xb3a58a,.184,.667,.054,.31,.030,.008,0,0,.042,1);
  b.box(0x8a806b,.382,.670,.054,.065,.028,.008,0,0,.055,1);
  for(const u of [-.138,.565])
    b.box(metal,u,.56,.057,.038,.033,.016,0,0,.14,1);
}

// An optional, partly buried salvage silhouette at the old transfer yard.
// The ordinary relay find is the only authority for hiding it.
function exposedTransferChassis(b){
  const rust=0x655044,iron=0x756755,rubber=0x443a33,hub=0x8c6b4d,silt=0x948068;
  for(const z of [-.76,.81]){
    b.beam(z<0?rust:iron,[-.93,.128,z],[.93,.219,z],.16,.15,1);
    for(const s of [-1,1]){
      const x=s*1.07,y=.165+(s>0?.07:0);
      // Rubber, metal face, and visible hub, sunk below the surrounding sand.
      b.cyl(rubber,x,y,z,.385,.245,12,0,0,Math.PI*.5);
      b.cyl(iron,x+s*.136,y,z,.27,.064,10,0,0,Math.PI*.5);
      b.cyl(hub,x+s*.185,y,z,.108,.06,8,0,0,Math.PI*.5);
    }
  }
  for(const s of [-1,1]){
    const x=s*.70;
    b.beam(iron,[x,.25,-1.08],[x,.52,.45],.14,.15,1);
    b.beam(rust,[x,.52,.45],[x*.89,.335,1.04],.14,.13,1);
  }
  b.beam(rust,[-.69,.421,.45],[.69,.421,.45],.095,.105,1);
  b.box(0x58554a,-.07,.275,-.555,1.29,.153,.64,.14,.016,-.067);
  b.box(hub,.013,.362,-.60,.65,.042,.215,.14,0,-.067);
  b.face(silt,0,[-1.28,.015,-.68],[-.03,.153,-.35],[-.45,.16,-1.15],[-1.10,.01,-1.36]);
}

// Six lengths already cut in the mill yard have been loaded onto the kei truck.
function timberDelivery(b,truck){
  const {x,z,yaw,s}=truck,f=Math.sin(yaw),r=Math.cos(yaw);
  const along=(heightAt(x+f*1.4,z+r*1.4)-heightAt(x-f*1.4,z-r*1.4))/2.8;
  const across=(heightAt(x+r,z-f)-heightAt(x-r,z+f))*.5;
  const tilt=new T.Euler(-Math.atan(along),yaw,Math.atan(across),'YXZ');
  b.base.makeRotationFromEuler(tilt);
  b.base.scale(new T.Vector3(s,s,s)).setPosition(x,heightAt(x,z)-.035,z);
  const stock=[[-.42,.91, .02,1.79,.178],[-.02,.90,-.02,1.9,.194],[.385,.902,.006,1.73,.186],
    [-.21,1.22,-.045,2.03,.193],[.194,1.236,.013,1.90,.163],[.010,1.497,-.07,2.02,.168]];
  for(const [u,v,shift,len,r] of stock){
    const c=-.73+shift, end=c-len*.5-.001;
    b.cyl(v>1.45?0x845d3a:0x755234,u,v,c,r,len,8,Math.PI*.5,0,0,2);
    for(const side of [-1,1]){
      const z=c+side*(len*.5+.001);
      const ring=(theta)=>[u+r*.947*Math.cos(theta),v+r*.947*Math.sin(theta),z];
      const rim=Array.from({length:8},(_,i)=>ring(i*TAU/8));
      if(side<0)rim.reverse();
      b.face(side<0?0xe8c38a:0xb18b62,3,...rim);
    }
    b.box(0x685445,u+r*.39,v, end-.0004,r*.07,r*.91,.001,0,0,.34,3);
  }
  // Two recycled lashings arch over the load and stay inside the truck bed.
  for(const z of [-1.29,-.21]){
    const rib=[[-.613,.79,z],[-.515,1.13,z],[-.361,1.346,z],[-.207,1.471,z],[-.084,1.648,z],
      [.068,1.655,z],[.192,1.489,z],[.39,1.322,z],[.554,1.123,z],[.592,.79,z]];
    for(let i=1;i<rib.length;i++)b.beam(0x4e4330,rib[i-1],rib[i],.031,.038,2);
  }
}
function special(b,kind,detail,rand,heatingSide=0,timberLoaded=false){
  if(kind==='crane'){
    b.cyl(iron,0,3.6,0,.61,9.53,8);b.box(0x9f5832,0,7.4,0,3.2,1.85,2.57);
    pane(b,0,7.5,1.31,2,.87,false);
    b.beam(rust,[0,7,0],[8.21,13.2,0],.49,.73);
    b.beam(iron,[0,8.54,0],[8.6,13.26,0],.28,.66);
    for(let i=0;i<7;i++)b.beam(lead,[i+1,7.6+i*.74,0],[i+.34,8.73+i*.55,0],.18);
    b.beam(dark,[8.1,13.12,0],[8.16,4.18,.4],.071);b.box(ochre,8.15,4.1,.4,.45,.5,.46);
  }else if(kind==='well'){
    for(const s of [-1,1]){
      b.cyl(s<0?rust:zinc,1.4*s,1.32,0,1.31,4.51,14);
      b.cyl(cream,1.4*s,2.23,0,1.34,.44,14);
      if(s===heatingSide)continue; // The replacement riser enters this tank directly.
      b.cyl(blue,1.4*s,5.18,0,.41,4.12,9);
      b.cyl(dark,1.4*s,6.97,0,.61,.3);
    }
    b.cyl(iron,0,4.51,0,.25,4,8,0,0,Math.PI*.5);
  }else if(kind==='rack'||kind==='log'){
    for(let i=0;i<3;i++)for(let j=0;j<5-i;j++){
      const y=.39+i*.61,z=(j-(4-i)/2)*.71;
      if(kind==='log'){
        const len=6+rand()*.3;
        if(timberLoaded&&(i===2||i===1&&j>=1))continue;
        b.cyl(wood,0,y,z,.35,len,8,0,0,Math.PI*.5,2);
        for(const side of [-1,1])b.cyl(0xd3a368,side*3.18,y,z,.288,.031,8,0,0,Math.PI*.5,2);
      }else b.box(i===2?0xf0e1bf:cream,0,y,z,6-i*.4,.66,.665,0,.02,0,3);
    }
    for(const x of [-1.9,1.9])b.box(iron,x,.99,0,.15,2.2,3.77);
  }else if(kind==='gate'){
    for(const s of [-1,1]){
      b.box(wood,s*7,3.27,0,.38,9.65,.42,0,0,0,2);
      b.box(iron,s*7,1.42,0,.54,3.47,.59);
      for(let i=0;i<3;i++)b.box(i%2?rust:ochre,s*7,1.41+i*.57,.33,.55,.24,.11,0,0,-.26);
      b.box(iron,s*6.51,6.25,0,2,.16,.21);
      b.beam(wood2,[s*7,5.11,0],[s*5.27,6.9,0],.23,.24,2);
    }
    b.box(wood,0,7.06,0,15.55,.43,.51,0,0,.013,2);
    b.box(iron,0,7.58,0,15.22,.17,.35);
    b.box(blue,0,7.24,.31,4.19,1.27,.16);
    for(const s of [-1,1])for(let i=0;i<4;i++)b.box(cream,s*(2.54+i*.9),7.06,.31,.26,.41,.06,0,0,.36*s,2);
    wire(b,[-7,6.76,.31],[7,6.81,.31],.85,true);
  }else if(kind==='cable'){
    b.box(wood,0,3.4,0,.22,8.88,.22,0,0,.024,2);
    b.box(iron,0,7.41,0,3.19,.18,.31);
    for(let i=-1;i<=1;i++)b.cyl(cream,i*1.29,7.66,0,.099,.36,6);
  }else if(kind==='pile'){
    // Seven of the existing scrap pieces form a dead inspection frame just
    // beyond the pass. The swing of the broken top points away from the road.
    b.box(lead,0,.18,0,2.97,.53,1.45,0,0,-.04);
    b.beam(iron,[-1.24,.12,-.42],[-.78,3.75,-.46],.26,.39);
    b.beam(rust,[1.12,.17,-.19],[.77,1.57,-.35],.28,.34);
    b.beam(lead,[-.97,3.76,-.46],[.89,2.64,-.25],.24,.35);
    b.beam(iron,[-1.02,1.87,-.41],[.48,2.91,-.30],.12,.22);
    b.box(0x63615a,.31,3.38,-.37,1.91,.23,.58,.20,-.12,-.52);
    b.box(rust,.38,.54,.40,1.52,.119,.98,.49,.06,-.15);
  }
}

// The two patched wellheads share one raised insulated line. Its expansion bend
// breaks the snowy skyline; both risers stay on the existing tanks, off the road.
function heatMain(b){
  const x=-223.918,z=-619.159,dx=3.38,dz=-20.365,L=Math.hypot(dx,dz);
  b.at(x,15.04,z,Math.atan2(-dz,dx));
  const enamel=0x276c69, copper=0xa64f2c,brass=0xd49f54;
  // Local horizontal position, elevation, tangent and material of the incoming span.
  const joints=[], joint=(u,v,angle,col=enamel)=>joints.push([u,v,angle,col]);
  const bend=(x,y,rad,from,to,col=copper)=>{
    for(let i=0;i<=3;i++){
      const t=(from+(to-from)*i/3)*Math.PI*.5;
      joint(x+rad*Math.cos(t),y+rad*Math.sin(t),t+Math.sign(to-from)*Math.PI*.5,i?col:enamel);
    }
  };
  joint(0,-4.94,Math.PI*.5);
  bend(1.45,-1.45,1.45,2,1);
  bend(6.15,.79,.79,-1,0);
  bend(7.78,1.09,.84,2,1);
  bend(12.65,1.09,.84,1,0);
  bend(14.28,.79,.79,2,3);
  bend(L-1.45,-1.45,1.45,1,0);
  joint(L,-4.94,Math.PI*-.5);
  // Uncapped rings form one continuous tube even through the elbows.
  let prev;
  for(const [u,v,a,col] of joints){
    const row=Array.from({length:8},(_,i)=>{
      const t=(i+.5)*TAU/8,r=.49*Math.cos(t);
      return [u-r*Math.sin(a),v+r*Math.cos(a),.49*Math.sin(t)];
    });
    if(prev)for(let i=0;i<8;i++){
      const j=(i+1)%8;
      b.face(col,1,prev[i],prev[j],row[j],row[i]);
    }
    prev=row;
  }
  const collar=(u,v,r,len,col,vertical=false,k=1)=>b.cyl(col,u,v,0,r,len,8,0,0,vertical?0:Math.PI/2,k);
  for(const u of [0,L]){
    collar(u,-2.15,.62,.33,iron,true);
    collar(u,-3.81,.64,.46,brass,true);
  }
  for(const [u,v] of [[1.75,0],[5.83,0],[8.41,1.93],[12.04,1.93],[14.61,0],[L-1.78,0]]){
    collar(u,v,.59,.31,v>0?brass:lead);
  }
  for(const u of [4.51,L-4.51]){
    collar(u,0,.59,.48,iron);
    b.box(iron,u,-.71,0,.17,.5,.18);
    b.box(dark,u,-.9,0,.61,.19,.61);
    b.box(0xffbb5c,u,-1.21,0,.38,.45,.38,0,0,0,4);
    b.box(iron,u,-1.49,0,.49,.11,.49);
  }
}
// Reuse the town vertex-painted material and one existing ruin batch. A low,
// half-raised shutter and faded spanner mark make this a garage, not a town.
function roadsideGarage(b){
  const coal=0x332c28,stone=0x62534a,tin=0x887361,rail=0x5e6559,oxide=0x8c593d,paint=0xc6b081;
  b.box(stone,0,-.48,-.38,6.65,.98,5.63);
  b.box(stone,0,1.28,-2.75,6.51,3.05,.32);
  for(const s of [-1,1]){
    b.box(tin,s*3.13,1.33,-.21,.27,3.03,5.16);
    b.box(stone,s*3.14,.30,-.22,.35,.85,5.18);
    b.box(rail,s*2.94,1.61,2.28,.22,3.52,.26,0,0,0,1);
    for(const i of [-1,0,1])b.box(oxide,s*3.277,1.44,-.22+i*1.33,.044,2.25,.06,0,0,0,1);
    // Hand-patched salvaged tin, streaks from the roof and salt on its sill.
    b.box(0x756454,s*3.284,.92,s*1.16,.047,.80,1.12,s*.045,0,0,1);
    b.box(0x836d5a,s*3.282,1.91,-s*.88,.041,1.52,.36,.086,0,0,1);
    for(const z of [-1.47,-.96,.93,1.11,1.98]){
      const h=.18+.37*(1+Math.sin(z*8.7))*.5;
      b.box(0x584c40,s*3.295,2.68-h*.5,z,.027,h,.085,0,0,0,1);
    }
  }
  b.box(coal,0,3.31,-.31,6.96,.20,5.63,.125);
  b.box(rail,0,3.45,-.31,7.02,.10,5.78,.125);
  for(let i=0;i<6;i++)b.box(i%3===0?oxide:tin,-2.94+i*1.18,3.53,-.31,1.13,.075,5.70,.125,i===5?.025:0);
  b.box(oxide,0,2.84,2.3,6.24,.73,.20);
  b.box(rail,0,2.87,2.437,5.56,.58,.13);
  for(let i=0;i<3;i++)b.box(i===1?tin:oxide,0,2.65+i*.165,2.525,5.53,.044,.084);
  b.box(coal,0,2.53,2.53,5.53,.064,.13);
  // Open floor, low stone approach and steel service strips.
  b.box(tin,0,-.065,1.44,5.84,.105,3.35);
  for(const x of [-.98,.98])b.box(rail,x,-.018,1.31,.28,.032,3.46,0,0,0,1);
  b.box(coal,-2.12,.47,-1.36,1.70,.91,.81);
  b.box(wood2,-2.12,.95,-1.36,1.79,.15,.89,0,0,0,2);
  b.cyl(coal,2.15,.55,-1.24,.52,.26,8,Math.PI/2,0,0,1);
  b.cyl(tin,2.15,.55,-1.08,.29,.12,8,Math.PI/2,0,0,1);
  for(const x of [-2.68,2.68]){
    for(let i=0;i<3;i++)b.box(i%2?coal:paint,x,.49+i*.275,2.44,.284,.105,.061,0,0,-.28,3);
  }
  // No graphic asset: a raised, geometry-only wrench on a chipped enamel plate.
  b.box(oxide,-.31,3.84,2.00,2.87,.72,.11,0,0,-.032);
  b.box(0x435d56,-.31,3.84,2.067,2.73,.62,.057,0,0,-.032,3);
  const sz=2.105,seg=(ax,ay,bx,by,w)=>b.beam(paint,[ax,ay,sz],[bx,by,sz],w,.04,3);
  seg(-1.30,3.80,.29,3.84,.105);
  seg(.25,3.84,.42,4.02,.082);seg(.25,3.84,.42,3.68,.082);
  seg(.41,4.02,.74,4.00,.077);seg(.41,3.68,.74,3.71,.077);
  for(const j of [-1,1])b.box(tin,-.31+j*1.26,3.84,2.12,.06,.061,.049,0,0,0,1);
}

// Two half-buried tracks make the lay-by visible after the low garage has
// passed outside the narrow camera. The graded road and its collisions are unchanged.
function garageApron(b){
  b.at();
  const shade=[0xa78b70,0x9b7d5f,0xaf957b,0x9c8265];
  const point=(x,z)=>[x,heightAt(x,z)+.031,z];
  for(const [z0,z1,depth] of [[-150,-168,1],[-189,-169,0]]){
    const tX=t=>-4.68-2.6*t*t*(3-2*t);
    for(const j of [-1,1])for(let i=0;i<17;i++){
      const f=i/17,g=(i+([.68,.965,.83,.935])[i%4])/17;
      const a=z0+(z1-z0)*f,k=z0+(z1-z0)*g;
      const d=j*(.78+.045*Math.sin(7*f)),w=(.10+.075*f)*(.84+.17*Math.cos(1.7*i+j));
      const x=tX(f)+d,y=tX(g)+d,off=.06*Math.sin(2.4*i+j);
      const vertices=[point(x-w,a),point(x+w,a),point(y+w+off,k),point(y-w+off,k)];
      if(k>a)vertices.reverse();
      b.face(shade[(i+depth+(j>0?2:0))%4],3,...vertices);
    }
  }
}

// Excavation is a separate optional stop from the old chassis. Broken rails,
// a pile of tailings and a sealed inspection opening carry the clue in-world.
function digGalleryEntrance(scene,groups,material){
  const x=-54.99,z=-274.0,a=.52,y=heightAt(x,z),key=Math.round(x/97)+':'+Math.round(z/99);
  if(!groups.has(key))groups.set(key,{batch:new Batch(),x,z});
  const b=groups.get(key).batch.at(x,y,z,a);
  const dark=0x3b3430,ore=0x7d6b5c,rust=0x8e563d,stone=0x69584a,steel=0x4b5755,amber=0xcfa766,oxidePlate=0x426e68,iron=0x4b4841;
  // A low stone collar, not a door facade. The liner sits just above the
  // existing terrain so the recess reads without cutting collision or earth.
  for(const side of [-1,1]){
    b.box(stone,side*1.41,.38,-.65,.43,.79,2.89,0,0,side*.032,0);
    b.box(ore,side*1.40,.767,-.65,.49,.125,2.80,0,0,side*.022,0);
    b.box(dark,side*1.21,.40,-.67,.055,.65,2.42,0,0,0,3);
  }
  b.box(stone,0,.34,.68,2.50,.67,.31,.025,0,0,0);
  b.box(ore,0,.688,.68,2.52,.115,.35,.025,0,0,0);
  b.box(stone,0,.39,-1.95,2.59,.80,.37,0,0,0,0);
  b.box(ore,0,.787,-1.96,2.59,.12,.37,0,0,0,0);
  b.box(0x252a29,0,.133,-.68,2.43,.073,2.48,0,0,0,3);
  b.box(0x343938,0,.437,-1.74,2.39,.633,.064,0,0,0,3);
  for(const u of [-.60,.57]){
    b.beam(rust,[u,-.012,1.02],[u,-.10,2.68],.088,.062);
    b.beam(dark,[u,-.01,2.88],[u+.11,-.09,3.39],.071,.054);
  }
  for(const v of [1.4,2.09,2.61])b.box(0x766454,0,-.009,v,1.64,.12,.13,0,.05*Math.sin(v),0,2);
  // Worn reference plate on the post, no marker light or UI cue.
  b.box(iron,1.83,.08,.95,.47,.25,.49);
  b.box(rust,1.87,1.18,.95,.127,2.3,.12,0,0,-.041);
  b.box(oxidePlate,1.91,2.18,.98,.96,.64,.096,0,.08,-.041);
  b.box(amber,1.93,2.17,1.038,.59,.115,.035,0,.08,-.041,3);
  b.box(amber,1.74,2.27,1.045,.11,.108,.034,0,.08,-.041,3);
  // Angular mounds, not solid cover against the driveable apron.
  const rand=rng(17364),loam=[0x93816c,0x746357,0xa58f75,0x7b6759];
  for(const [u,v,w,h] of [[-2.12,-1.35,1.02,.51],[2.05,-1.35,1.16,.54],[-2.31,.12,.81,.34],[2.39,.73,.72,.29],[.92,1.81,.48,.21],[-1.02,1.53,.51,.28]]){
    const ring=Array.from({length:5},(_,i)=>[u+w*Math.cos(i*TAU/5),-.067+.048*rand(),v+w*.74*Math.sin(i*TAU/5)]);
    for(let i=0;i<5;i++)b.face(loam[i%loam.length],0,ring[(i+1)%5],ring[i],[u-.09,h,v+.08]);
  }
  // Pack both poses into the one existing culled draw. Only an upper pair of
  // irons peeks through before clearing; the hatch then lies off the curb.
  const hatch=new Batch().at(x,y,z,a);
  for(const u of [-.06,.80])
    hatch.box(steel,u,.945,-1.38,.11,.35,.118,-.14,0,0,1);
  for(let i=0;i<5;i++)
    hatch.box(i%2?iron:steel,0,.795,-.60+(i-2)*.471,2.47,.117,.480,.035,0,0,1);
  hatch.box(amber,-.61,.868,-.32,.41,.032,.094,0,0,0,3);
  hatch.box(loam[1],.85,.897,.12,.59,.152,.57,.022,-.31,.12,0);
  hatch.box(loam[2],-.94,.878,-1.04,.33,.122,.44,.09,.44,-.04,0);
  const closed=hatch.i.length;
  for(const u of [-.06,.80]){
    hatch.beam(steel,[u,.168,-1.49],[u,1.403,-1.27],.112,.094,1);
    hatch.beam(oxidePlate,[u,1.397,-1.27],[u,.834,-1.65],.087,.091,1);
  }
  for(let i=0;i<6;i++){
    const h=.24+i*.214,v=-1.49+(h-.168)*.178;
    hatch.box(i>1?0xa07c5b:rust,.37,h,v+.058,.96,.069,.103,0,0,0,1);
  }
  for(let i=0;i<5;i++)
    hatch.box(i%2?iron:steel,2.18,.24+(i-2)*.057,-.60+(i-2)*.33,1.10,.095,.341,.17,.24,0,1);
  hatch.box(amber,2.17,.287,-.44,.30,.039,.088,.17,.24,0,3);
  const cover=hatch.mesh(material,'旧導水坑・掘り出した鉄蓋'),origin=new T.Vector3(x,y,z);
  const opened=hatch.i.length-closed;
  cover.geometry.setDrawRange(0,closed);scene.add(cover);
  let wasOpen=false;
  return (s,c)=>{
    cover.visible=origin.distanceToSquared(c.position)<95*95;
    if(!cover.visible||wasOpen===!!s.digGalleryOpen)return;
    wasOpen=!!s.digGalleryOpen;
    cover.geometry.setDrawRange(wasOpen?closed:0,wasOpen?opened:closed);
  };
}

// Reuse the last utility pole and the existing cable batch: no new draw,
// obstacle or survey entry. Wind here follows the smoke's eastward drift.
function passSock(b,[x,z]){
  b.at(x,heightAt(x,z),z);
  const hinge=[-.09,9.17,-.12];
  b.beam(iron,[-.09,7.38,-.12],[-.09,9.32,-.12],.115);
  const rings=Array.from({length:6},(_,i)=>Array.from({length:8},(_,j)=>{
    const t=i/5,a=j*TAU/8,r=.55-.34*t;
    return [.71+3.8*t,9.17-.41*t-.42*t*t+r*Math.cos(a),-.12-.56*t+r*Math.sin(a)];
  }));
  for(const j of [0,3,5])b.beam(dark,hinge,rings[0][j],.035);
  const first=b.p.length,links=rings.map(()=>[]);
  for(let i=0;i<5;i++)for(let j=0;j<8;j++){
    const u=(j+1)%8,r=rings[i],n=rings[i+1];
    // Quad corners are duplicated along the seams. Move copies as one ring.
    const a=b.p.length-first;
    links[i].push(a,a+3); links[i+1].push(a+6,a+9);
    b.face(i%2?0xffeac1:0xf35020,3,r[j],r[u],n[u],n[j]);
  }
  b.at();
  const base=new Float32Array(b.p.slice(first));
  let last=-1;
  return (position,s,camera)=>{
    if(Math.abs(camera.position.z-z)>95||Math.abs(camera.position.x-x)>95||Math.abs(s.time-last)<1/24)return;
    last=s.time;
    for(let i=1;i<=5;i++){
      const t=i/5,lift=t*(.23*Math.sin(s.time*3.6-t*4)+.11*Math.sin(s.time*6.2-t*6));
      const sway=t*.22*Math.cos(s.time*2.8-t*3);
      for(const index of links[i]){
        position.array[first+index+1]=base[index+1]+lift;
        position.array[first+index+2]=base[index+2]+sway;
      }
    }
    position.clearUpdateRanges();position.addUpdateRange(first,base.length);position.needsUpdate=true;
  };
}

export function buildSettlements(scene,material){
  const homeUpdate=hearth(scene,material);
  const groups=new Map(),rotors=[];
  for(const [kind,x,z,yaw,s] of structures){
    const rand=rng(13261+Math.round(x*17-z));
    const k=Math.round(x/97)+':'+Math.round(z/99);
    if(!groups.has(k))groups.set(k,{batch:new Batch(),x,z});
    // The disused crane is frozen across the transfer yard, not turned
    // away from its approach. The pedestal and obstacle do not move.
    const b=groups.get(k).batch.at(x,heightAt(x,z),z,kind==='crane'?yaw-2.1:yaw,s);
    if(starterPlot(x,z)){ruinedPlot(b,kind,x,z);continue;}
    const near=Math.abs(x)<68;
    if(kind==='well'&&x===-219&&z===-640){
      heatMain(b);
      b.at(x,heightAt(x,z),z,yaw,s);
    }
    if(kind==='mill'&&x===-348&&z===-326){
      timberDrag(b.at());
      b.at(x,heightAt(x,z),z,yaw,s);
    }
    if(['repair','shack','mill','salt','steam'].includes(kind))house(b,kind,rand,true,kind==='shack'&&x===-9&&z===17);
    else if(['water','broken'].includes(kind))tower(b,kind==='broken',true,kind==='water'&&x===-355&&z===-310,kind==='broken'&&x===286&&z===-578,kind==='water'&&x===-13&&z===-17);
    else if(kind==='truss'||kind==='wind'){
      truss(b,kind);
      if(kind==='truss'&&x===-11&&z===-221)saltLighter(b);
      if(kind==='wind'){
        const blades=new Batch();rotor(blades);
        const o=blades.mesh(material,'揚水風車');o.position.set(x+Math.sin(yaw)*s*1.08,heightAt(x,z)+9.39*s,z+Math.cos(yaw)*s*1.08);
        o.rotation.order='YXZ';o.rotation.y=yaw;o.scale.setScalar(s);rotors.push(o);scene.add(o);
      }
    }else if(kind==='wreck'){
      if(x===-11&&z===-267)saltQuay(b,rand);
      else if(x===-48&&z===-244)deadRailBed(b);
      else if(x===292&&z===-563)failedIntake(b,rand);
      else ruin(b,kind,rand,true);
    }
    else if(kind==='well'){
      special(b,kind,near,rand,x===-219&&z===-640?-1:x===-224&&z===-618?1:0);
    }else{
      const truck=kind==='log'&&x===-339&&z===-298
        ?dressing.find(o=>o.name==='CarKeiTruck'&&o.x===-348&&o.z===-315):null;
      special(b,kind,near,rand,0,Boolean(truck));
      if(truck)timberDelivery(b,truck);
    }
  }
  hiddenPostShell(groups.get('0:0').batch);oldHighStreet(groups.get('0:0').batch);outskirtsArt(groups.get('0:0').batch);
  const {x:gx,z:gz,yaw:gy}=fieldGarage.building;
  const key=Math.round(gx/97)+':'+Math.round(gz/99);
  let garage=groups.get(key);
  if(!garage){garage={batch:new Batch(),x:gx,z:gz};groups.set(key,garage);}
  roadsideGarage(garage.batch.at(gx,heightAt(gx,gz)+.095,gz,gy));
  garageApron(garage.batch);
  const digUpdate=digGalleryEntrance(scene,groups,material);
  const wx=-45.7,wz=-261.8,waymark=groups.get(Math.round(wx/97)+':'+Math.round(wz/99));
  if(waymark)railWaymark(waymark.batch.at(wx,heightAt(wx,wz)+.025,wz,.63));
  const tx=-39.9,tz=-256.6,transferKey=Math.round(tx/97)+':'+Math.round(tz/99);
  const transferGroup=groups.get(transferKey);
  const chassisAura=transferGroup&&createRareAura(scene,{id:'relay-chassis',x:tx,y:heightAt(tx,tz)+.73,z:tz});
  // Append last so hiding this find just shortens an existing mesh's draw range.
  const intactCount=transferGroup?.batch.i.length;
  if(transferGroup)exposedTransferChassis(transferGroup.batch.at(tx,heightAt(tx,tz)+.016,tz,.55));
  const list=[];
  let transferMesh=null,transferTaken=null;
  for(const [k,{batch,x,z}] of groups){
    const o=batch.mesh(material,'集落・廃構 '+k);scene.add(o);list.push({o,x,z});
    if(k===transferKey)transferMesh=o;
  }
  const b=new Batch(),poles=[[-7,-28],[-8.8,-44],[-8.4,-65],[-8.2,-88]];
  for(let i=1;i<poles.length;i++){
    const [x,z]=poles[i-1],[xx,zz]=poles[i];
    for(const side of [-1,1])wire(b,[x+side*1.29,heightAt(x,z)+7.77,z],[xx+side*1.29,heightAt(xx,zz)+7.77,zz],1.23+side*.26);
  }
  const glint=saltGlint(scene);
  const ridge=new Batch(),relayUpdate=relayStop(scene,ridge,material);
  const wave=passSock(ridge,poles.at(-1)),closeRidge=ridge.mesh(material,'峠の標識・街道側');
  const farRidge=new Batch(),rx=-4.96,rz=-69,ry=heightAt(rx,rz);
  farRidge.at(rx,ry,rz);
  for(const i of [-1,1])farRidge.beam(0x5a534c,[i*1.28,.1,.3],[i*1.33,3.56+i*.21,.38],.18,.20,2);
  farRidge.beam(0x756957,[-1.44,3.38,.41],[1.4,3.71,.32],.23,.65,2);
  farRidge.beam(0x716456,[-1.24,.63,-.1],[.67,2.91,-.28],.13,.15,2);
  const silhouette=farRidge.mesh(material,'遥かな旧線詰所・色の落ちた残材'),cables=b.mesh(material,'峠の配線');
  scene.add(cables,closeRidge,silhouette);
  return (s,camera)=>{
    const distantFromPost=Math.hypot(s.x-rx,s.z-rz)>38;
    closeRidge.visible=!distantFromPost;silhouette.visible=distantFromPost;
    if(!distantFromPost)wave(closeRidge.geometry.attributes.position,s,camera);
    glint(s,camera);homeUpdate(s,camera);relayUpdate(s,camera);digUpdate(s,camera);
    const dug=s.excavated.includes('relay');
    chassisAura?.(s,camera,dug);
    if(transferMesh&&transferTaken!==dug){
      transferTaken=dug;transferMesh.geometry.setDrawRange(0,dug?intactCount:Infinity);
    }
    for(const {o,x,z} of list)o.visible=Math.hypot(x-camera.position.x,z-camera.position.z)<(s.tier===2?600:430);
    for(const r of rotors){r.visible=r.position.distanceTo(camera.position)<432;r.rotation.z=s.time*.52}
  };
}

