import * as T from './vendor/three.module.min.js';
import {Batch} from './geometry.js';
import {heightAt,rng,structures,TAU} from './world.js';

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
  b.box(dark,0,y-.135,z,w,.25,d,angle);
  b.box(color,0,y+.013,z,w+.06,.15,d+.05,angle);
  if(detail){
    const count=Math.ceil(w/.34);
    for(let i=0;i<count;i++)b.box(i%4?color:zinc,-w*.5+(i+.5)*w/count,y+.107,z,.041,.078,d-.02,angle);
    for(let i=0;i<4;i++)b.box([rust,lead,wood,zinc][i],(i-1.3)*w*.21,y+.163+.21*Math.sin(i)*Math.sin(angle),z-.25*Math.sin(i),.8,.036,d*.53,angle,i*.018);
  }
}
function house(b,kind,rand,detail){
  const repair=kind==='repair'||kind==='mill',salt=kind==='salt',steam=kind==='steam';
  const h=repair?4.73:3.6,w=repair?8.6:7.4,d=repair?6.2:5.63;
  const base=salt?1.07:.23,front=d*.5;
  const siding=repair?0x87543d:salt?0x6c9891:steam?0x965844:rand()>.5?0xc3ae89:0x9c7657;
  const roof=repair?0x517879:salt?0xae704c:0x8f5441;
  const f=(x,y,z,c=wood)=>b.box(c,x,y,z,.2,h+base+1.43,.21,0,0,0,2);
  b.box(0x594e46,0,base-.41,0,w+.21,.91,d+.16);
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
  const peak=h+base+.86;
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
    for(let i=0;i<6;i++)b.box(i%2?iron:wood2,-2.33+i*.57,base+2.01,front+.207,.078,.58+rand()*.73,.11);
    b.box(glass,-.87,base+2.77,front+.25,2.98,.14,.15,0,0,0,4);
    b.box(blue,-.89,base+3.54,front+.14,3.96,.86,.22);
    for(let i=0;i<3;i++)b.box(cream,-2.36+i*.53,base+3.54,front+.28,.22,.8,.07,0,0,-.47);
  }else{
    b.box(blue,-.82,base+1.25,front+.19,1.25,2.53,.16);
    b.box(iron,-.83,base+1.93,front+.29,.86,.45,.088);
    b.box(ochre,-.34,base+1.12,front+.36,.11,.09,.15);
    pane(b,-2.33,base+1.86,front+.07,1.03,.96,true);
  }
  pane(b,w*.268,base+1.94,front+.07,repair?2.04:1.73,1.2);
  const over=front+1.04;
  batteredRoof(b,w+.58,over,h+base-1.04,2.17,.165,repair?0xad5d39:roof,detail);
  for(const s of [-1,1]){
    b.box(wood,s*(w*.5-.23),1.24+base,front+1.95,.17,h+1.7,.18,0,0,0,2);
    b.beam(wood2,[s*(w*.5-.22),h+base-1.93,front+1.96],[s*(w*.5-1.23),h+base-1.36,front+1.96],.136,.14,2);
  }
  b.box(iron,0,base+h-1.3,front+2,w+.18,.19,.21);
  b.cyl(iron,w*.29,peak+.17,-.71,.27,3.59);
  b.cyl(zinc,w*.29,peak+1.87,-.71,.38,.29);
  if(detail){
    for(let i=0;i<7;i++)b.box(wood,-w*.45+i*.97,base+.26,front+.15,.83,.51,.17,0,0,0,2);
    if(!salt)for(let i=0;i<3;i++)b.box(wood2,-.5,.085-i*.08,front+2.45+i*.36,2.4,.16,.43,0,0,0,2);
    if(salt)for(let i=0;i<5;i++)b.box(wood2,-.5,.89-i*.18,front+2.02+i*.39,2.4,.19,.46,0,0,0,2);
    for(let i=0;i<4;i++){
      const x=w*.43-.27*i;
      b.box([red,lead,cream,wood][i],x,base+.39,front+1.24,.33,.67,.51,.17,0,-.11*i);
    }
    if(repair)wire(b,[-w*.54,h+base-.76,front+2.17],[w*.53,h+base-.76,front+2.17],.46,true);
  }
}
function tower(b,broken,detail){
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
  b.cyl(broken?0x786459:0xa4694c,0,8.17,0,2.03,4.3,16,0,0,a);
  for(let i=-2;i<=2;i++)b.cyl(i===0?cream:iron,-Math.sin(a)*i,8.17+Math.cos(a)*i,0,2.11,i===0?.48:.131,16,0,0,a);
  b.cyl(lead,-Math.sin(a)*2.28,8.17+Math.cos(a)*2.28,0,2.18,.24,16,0,0,a);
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
function special(b,kind,detail,rand){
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
      b.cyl(blue,1.4*s,5.18,0,.41,4.12,9);
      b.cyl(dark,1.4*s,6.97,0,.61,.3);
    }
    b.cyl(iron,0,4.51,0,.25,4,8,0,0,Math.PI*.5);
  }else if(kind==='rack'||kind==='log'){
    for(let i=0;i<3;i++)for(let j=0;j<5-i;j++){
      const y=.39+i*.61,z=(j-(4-i)/2)*.71;
      if(kind==='log'){
        b.cyl(wood,0,y,z,.35,6+rand()*.3,8,0,0,Math.PI*.5,2);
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
      b.cyl(glass,s*5.77,5.93,0,.19,.55,8,0,0,0,4);
      b.cyl(iron,s*5.77,6.16,0,.36,.16,8);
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
    for(let i=0;i<7;i++)b.box(i%2?zinc:rust,(rand()-.5)*2,.38+rand()*.24,(rand()-.5)*2.6,2+rand(),.14,.81,rand(),rand()*1.38,rand()*.41);
  }
}
export function buildSettlements(scene,material){
  const groups=new Map(),rotors=[];
  for(const [kind,x,z,yaw,s] of structures){
    const rand=rng(13261+Math.round(x*17-z));
    const k=Math.round(x/97)+':'+Math.round(z/99);
    if(!groups.has(k))groups.set(k,{batch:new Batch(),x,z});
    const b=groups.get(k).batch.at(x,heightAt(x,z),z,yaw,s);
    const near=Math.abs(x)<68;
    if(['repair','shack','mill','salt','steam'].includes(kind))house(b,kind,rand,true);
    else if(['water','broken'].includes(kind))tower(b,kind==='broken',true);
    else if(kind==='truss'||kind==='wind'){
      truss(b,kind);
      if(kind==='wind'){
        const blades=new Batch();rotor(blades);
        const o=blades.mesh(material,'揚水風車');o.position.set(x+Math.sin(yaw)*s*1.08,heightAt(x,z)+9.39*s,z+Math.cos(yaw)*s*1.08);
        o.rotation.order='YXZ';o.rotation.y=yaw;o.scale.setScalar(s);rotors.push(o);scene.add(o);
      }
    }else if(kind==='wreck')ruin(b,kind,rand,true);
    else special(b,kind,near,rand);
  }
  const list=[];
  for(const [k,{batch,x,z}] of groups){
    const o=batch.mesh(material,'集落・廃構 '+k);scene.add(o);list.push({o,x,z});
  }
  const b=new Batch(),poles=[[-7,-28],[-8.8,-44],[-8.4,-65],[-8.2,-88]];
  for(let i=1;i<poles.length;i++){
    const [x,z]=poles[i-1],[xx,zz]=poles[i];
    for(const side of [-1,1])wire(b,[x+side*1.29,heightAt(x,z)+7.77,z],[xx+side*1.29,heightAt(xx,zz)+7.77,zz],1.23+side*.26);
  }
  scene.add(b.mesh(material,'峠の配線'));
  return (s,camera)=>{
    for(const {o,x,z} of list)o.visible=Math.hypot(x-camera.position.x,z-camera.position.z)<(s.tier===2?600:430);
    for(const r of rotors){r.visible=r.position.distanceTo(camera.position)<432;r.rotation.z=s.time*.52}
  };
}

