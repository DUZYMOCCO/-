import * as T from './vendor/three.module.min.js';
import {Batch} from './geometry.js';
import {garageSurface,GARAGE_LAMPS} from './hearth-garage-material.js';

function rng(seed){return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)}
const brass=0x9c8055,iron=0x444742,dark=0x292c29,copper=0x8b6345,glass=0x344c4a,pine=0x695540;
const rock=[0x626559,0x646157,0x747365,0x62675f,0x797871,0x72716a,0x585b54,0x6a675c];
export function makeHearthGarage(scene,{sign,workshopDoor=null}){
 const B=new Batch(),E=new Batch();const next=rng(745536),mix=(a,b,t)=>new T.Color(a).lerp(new T.Color(b),t).getHex();
 const R=()=>rock[(next()*rock.length)|0],range=(a,b)=>a+(b-a)*next();
 const box=(c,x,y,z,w,h,d,a=0,b=0,q=0,k=3)=>B.box(c,x,y,z,w,h,d,a,b,q,k);
 const stone=(c,x,y,z,w,h,d,a=0,b=0,q=0)=>box(c,x,y,z,w,h,d,a,b,q,2);
 const floor=(c,x,y,z,w,d,k=1)=>box(c,x,y,z,w,.036,d,0,0,0,k);
 const peg=(c,x,y,z,r,h,n=8,rx=0,ry=0,rz=0)=>B.cyl(c,x,y,z,r,h,n,rx,ry,rz,3);
 const pipe=(c,a,b,r,n=8)=>B.beam(c,a,b,r,r,3,n);
 const shell=(t,a,b,c,d)=>B.face(t,2,a,b,c,d);
 const glow=(...a)=>E.box(...a);
 // Concrete over the old tracks with a recessed culvert between driving lanes.
 floor(0x696760,0,-.022,0,20.38,35.95);
 for(const s of [-1,1]){
  floor(0x79766b,s*7.68,.034,-.36,4.10,34.45,2);
  floor(0x8e8974,s*5.56,.033,-.35,.19,34.55,2);
  floor(0x383a34,s*2.93,-.004,-.2,.40,34.0,3);
  floor(0x282c26,s*3.13,.002,-.2,.045,34.05,3);
  for(let k=0;k<6;k++){const z=12.4-4.88*k;
   // Flattened inspection grates, dock numbers and broken painted safety strips.
   box(iron,s*2.98,.024,z,.39,.040,.77);box(dark,s*2.98,.046,z,.27,.003,.63);
   for(let i=0;i<8;i++)box(0x67695c,s*2.98,.050,z-.27+i*.075,.29,.012,.027);
   for(let i=0;i<5;i++){const v=z-.99+i*.28;box(i%2?0xb6a463:0x555242,s*3.38,.001,v,.26,.006,.26,0,-s*.26,0,3);}
  }
 }
 // Excavated rock behind reconstructed stone walls. Relief is selective, not a grid of cubes.
 for(let j=0;j<14;j++){
  const z=17.6-j*2.56;
  for(let k=0;k<18;k++){
   const a=k*Math.PI/18,b=(k+1)*Math.PI/18;
   const p=(theta,col,q)=>[(9.99+Math.sin(col*.82+q*.63)*.38+Math.sin(q*.43)*.32)*Math.cos(theta),3.72+(4.82+Math.sin(col*.5+q*.76)*.44+Math.cos(q*.39)*.38)*Math.sin(theta),17.6-col*2.56];
   const u=p(a,j,k),v=p(b,j,k+1),w=p(b,j+1,k+1),x=p(a,j+1,k);
   B.face(R(),2,u,v,w);B.face(R(),2,u,w,x);
  }
 }
 for(const s of [-1,1]){
  stone(0x51574f,s*9.96,1.74,0,.53,3.6,36.0);
  for(let row=0;row<6;row++){
   let z=-17.65-(row%2)*.55;
   while(z<17.8){const w=range(.62,1.68),h=range(.47,.55),f=Math.min(17.8,z+w);
     if(f-z>.12){
       const X=s*range(9.72,9.86),y=row*.55+.27,front=X-s*range(.19,.29),bevel=.045;
       const p=(n,b,k=front)=>[k,y+b,z+n];
       B.face(R(),2,p(bevel,-h*.5+.031),p(f-z-bevel,-h*.5),p(f-z-.034,h*.5-.05),p(.08,h*.5));
       B.face(0x626456,2,p(.08,h*.5),p(f-z-.034,h*.5-.05),p(f-z-.026,h*.5-.02,X),p(.059,h*.5+.021,X));
     }z=f+range(.016,.035);
   }
  }
  stone(0x5c5d51,s*9.53,.115,0,.52,.23,35.5);
  for(let p=0;p<3;p++){
    const y=3.43+p*.205,x=s*(9.31-p*.105),c=p===1?copper:0x557066;
    pipe(c,[x,y,16.4],[x,y,-16.15],.052+(p%2)*.023);
    for(let j=0;j<10;j++){const z=15.9-j*3.45;
     peg(iron,x,y,z,.079+(p%2)*.03,.115,8,Math.PI/2);
     if(j%3===0)box(dark,x+s*.092,y-.08,z,.25,.31,.07);
    }
  }
 }
 // Reinforced old ribs with inset iron load plates, at five distinct bays.
 for(const z of [13.9,6.71,-.55,-7.82,-15.04]){
  for(const s of [-1,1]){
   stone(0x68675d,s*9.04,1.62,z,.92,3.24,.92);
   stone(0x7d7968,s*8.94,.205,z,.97,.41,1.04);
   stone(0x69685d,s*9.06,3.28,z,1.12,.37,1.03);
   box(iron,s*8.51,1.26,z,.063,1.68,.39);
   for(const i of [-1,1])for(const j of [-1,1])peg(brass,s*8.477,1.26+i*.70,z+j*.138,.037,.025,6,0,0,Math.PI/2);
  }
  const pt=a=>[9.13*Math.cos(a),3.38+4.49*Math.sin(a),z];
  for(let k=0;k<17;k++){const a=Math.PI*k/17,b=(k+1)*Math.PI/17,p=pt(a),q=pt(b);
   B.beam(k%3===0?0x747167:0x66685d,p,q,.55,.47,2);
   pipe(0x595c51,[p[0],p[1]-.26,p[2]+.23],[q[0],q[1]-.26,q[2]+.23],.055,0);
  }
 }
 // Vehicle entrance shutter, the actual route continues through its nearby sign.
 stone(0x4f554d,0,3.60,-17.65,20.8,7.9,1);
 stone(0x606259,0,7.52,-17.85,16.5,2.7,1);
 for(const s of [-1,1]){
  stone(0x717260,s*3.93,2.15,-16.77,.51,4.30,.83);
  box(0x3e4a45,s*6.89,1.42,-16.95,2.13,2.83,.260);
  box(0x36413c,s*6.89,1.39,-16.78,1.81,2.51,.15);
  box(0x677265,s*6.65,1.38,-16.684,.16,.35,.07,0,0,.19);
  glow(0xf6bd78,s*6.93,2.99,-16.58,.37,.09,.091);
 }
 box(dark,0,2.13,-16.76,7.51,4.24,.28);
 for(let i=0;i<20;i++){
  const y=.11+i*.204;box(i%3?0x596358:0x657064,0,y,-16.55,7.18,.196,.094);
  box(0x333d37,0,y-.085,-16.491,7.16,.026,.022);
 }
 box(0x343c39,0,2.156,-16.43,.049,3.98,.11);
 for(const z of [-12.95,-14.8]){
  box(0x56605a,0,4.62,z,18.0,.35,.26);
  box(0x777668,0,4.82,z,18.2,.13,.07);
 }
 floor(0x806e57,0,4.742,-14.74,18.45,3.76,3);
 for(const x of [-8.9,-5.0,-1.68,1.69,5.23,8.9]){
  box(0x4b5149,x,2.31,-13.06,.235,4.62,.36);
  box(0x707063,x,.111,-13.06,.52,.222,.58);
  pipe(iron,[x,4.55,-13.08],[x+.63,4.55,-14.21],.057,0);
 }
 for(let k=0;k<5;k++){
  const x=-7.42+k*3.48;
  box(k%2?0x72614d:0x777264,x,6.0,-16.72,3.38,2.54,.23);
  box(0x594c3e,x-1.09,5.83,-16.56,.89,2.12,.12);
  box(dark,x+.45,6.22,-16.55,1.94,1.10,.12);
  const c=[0xce985c,0xf5c684,0xd7a874,0xa87958,0xe4ae72][k];
  for(let q=0;q<3;q++){
    const x0=x-.16+q*.61;
    glow(q===0?mix(c,0x544629,.40):c,x0,6.202,-16.466,.550,.974,.046);
    // Curtain and bits of interior silhouette are profile layers.
    glow(mix(c,0x6b492d,.55),x0-.17,6.42,-16.434,.187,.573,.014);
    glow(mix(c,0x4d3b2f,.41),x0,5.874,-16.420,.551,.109,.018);
  }
  for(const a of [-1,1]){
   box(pine,x+.43,6.20+a*.509,-16.405,1.91,.064,.115);
   box(0x494039,x+.46+a*.313,6.22,-16.405,.054,1.035,.114);
  }
  box(pine,x+.44,5.668,-16.392,2.06,.095,.30);
 }
 function guard(x0,z0,x1,z1,y0,y1){
  const len=Math.hypot(x1-x0,z1-z0),n=Math.ceil(len/1.28);
  for(let j=0;j<=n;j++){
   const x=x0+(x1-x0)*j/n,y=y0+(y1-y0)*j/n,z=z0+(z1-z0)*j/n;
   pipe(iron,[x,y,z],[x,y+.95,z],.035);box(iron,x,y+.023,z,.113,.037,.112);
  }
  pipe(0x908168,[x0,y0+.95,z0],[x1,y1+.95,z1],.044);
  pipe(0x656654,[x0,y0+.48,z0],[x1,y1+.48,z1],.024);
 }
 guard(-9,-12.87,8.30,-12.87,4.72,4.72);
 for(let j=0;j<22;j++){
  const z=-5.7-j*.33,y=(j+1)*.211;
  box(0x57594d,8.35,y-.077,z,1.58,.153,.347);
  box(0x828272,8.35,y+.006,z+.15,1.55,.025,.076);
 }
 for(const x of [7.55,9.10]){
  pipe(iron,[x,.16,-5.47],[x,4.64,-12.80],.123,0);
  guard(x,-5.52,x,-12.80,.22,4.72);
 }
 // Old rail crane. The position of the real traversal rail is untouched.
 for(const s of [-1,1]){
  box(0x5d5d50,s*7.66,6.21,0,.22,.30,34.4);
  box(0x7a7861,s*7.66,6.39,0,.36,.074,34.4);
  for(const z of [9.6,3.4,-3.0,-9.7,-15.2])pipe(iron,[s*7.66,6.43,z],[s*6.66,7.10,z],.092,0);
 }
 box(0x8b7141,0,6.29,-1.93,15.96,.27,.44);box(0x63543a,0,6.06,-1.93,15.98,.19,.51);
 box(iron,-2.05,5.93,-1.92,.76,.52,.67);peg(0x6c5541,-2.06,5.66,-1.95,.192,.43,10,0,0,Math.PI/2);
 pipe(iron,[-2.17,5.62,-1.95],[-2.17,3.75,-1.95],.020);
 peg(brass,-2.17,3.66,-1.95,.105,.18,8);
 for(const [x,y,z] of GARAGE_LAMPS){
   pipe(iron,[x,y+.21,z],[x,y+3.38,z],.036);peg(iron,x,y+.22,z,.15,.13,8);
   peg(0x4e4c3b,x,y+.11,z,.30,.17,12);
   E.cyl(0xffd59a,x,y-.008,z,.235,.044,12);
   for(let j=0;j<4;j++){const a=j*Math.PI/2;pipe(iron,[x+.247*Math.cos(a),y+.087,z+.247*Math.sin(a)],[x+.177*Math.cos(a),y-.137,z+.177*Math.sin(a)],.016,6);}
   const l=new T.PointLight(0xffbb78,41,15,1.68);l.position.set(x,y-.12,z);scene.add(l);
 }
 function hub(x,z,col,style,scale){
  B.at(x,.016,z,style===1?-.19:style===2?.14:-.06,scale);
  const tyre=0x353932,trim=mix(col,0x292f2c,.29),seam=mix(col,0xa89b75,.33);
  const roofY=[2.48,1.85,2.18][style],cz=style===1?.28:style===2?-.49:.03;
  const tyreLen=style===1?3.62:3.20;
  for(const s of [-1,1]){
   box(tyre,s*.92,.46,.012,.38,.66,tyreLen);
   for(let i=0;i<5;i++){
    const z=-tyreLen*.36+i*tyreLen*.181;peg(0x414842,s*1.06,.45,z,.337,.17,12,0,0,Math.PI/2);
    peg(0x726e56,s*1.155,.45,z,.203,.055,10,0,0,Math.PI/2);
    peg(0x4b493c,s*1.18,.45,z,.066,.087,8,0,0,Math.PI/2);
   }
   for(let i=0;i<16;i++){
    const z=-tyreLen*.49+i*tyreLen*.065;box(0x52554a,s*.94,.121,z,.42,.08,.069);if(i%2===0)box(0x55594d,s*1.102,.657,z,.086,.145,.052,.2,0,0);
   }
   box(trim,s*.91,.93,0,.37,.17,tyreLen+.27,0,0,s*.125);
   box(seam,s*.91,1.11,.27,.15,.08,1.8);
   box(0x4e4c3d,s*.98,.772,0,.27,.112,1.95);
  }
  box(col,0,.933,.008,1.95,.63,tyreLen+.23);
  box(trim,0,1.16,.09,2.04,.13,tyreLen+.21);
  const w=1.72,zf=cz+.71,zb=cz-.68,bot=1.27,top=roofY-.11,frontTop=zf-.23;
  const F=(s,y,z,k=1)=>[s*w*.50*k,y,z];
  for(const s of [-1,1]){
   B.face(trim,3,F(s,bot,zb),F(s,bot,zf),F(s,top,frontTop,.80),F(s,top,zb,.80));
   B.face(glass,3,F(s,top-.43,cz-.35,1.005),F(s,top-.44,frontTop-.075,1.005),F(s,top-.065,frontTop-.09,.844),F(s,top-.058,cz-.365,.844));
   pipe(seam,F(s,top-.48,cz-.36,1.009),F(s,top-.49,frontTop-.06,1.009),.018,0);
   box(0x9a8a69,s*.872,top-.62,cz+.02,.035,.041,.122);
   box(seam,s*.965,1.06,cz+.52,.20,.055,.31);
  }
  B.face(col,3,F(-1,bot,zf),F(1,bot,zf),F(1,top,frontTop,.80),F(-1,top,frontTop,.80));
  B.face(trim,3,F(-1,bot,zb),F(-1,top,zb,.80),F(1,top,zb,.80),F(1,bot,zb));
  const by=top-.50,bz=frontTop+(zf-frontTop)*.48;
  B.face(glass,3,F(-1,by,bz+.011,.79),F(1,by,bz+.011,.79),F(1,top-.08,frontTop+.067,.727),F(-1,top-.079,frontTop+.067,.727));
  pipe(0x4d5247,[0,by,bz+.02],[0,top-.07,frontTop+.07],.027,0);
  box(seam,0,roofY-.073,cz-.04,1.47,.104,1.25,.045);
  box(col,0,1.35,zf+.44,1.61,.24,.81,.085);
  box(dark,0,1.20,zf+.866,1.25,.24,.079);
  for(let j=0;j<6;j++)box(0x697063,0,1.113+j*.032,zf+.914,1.11,.011,.029);
  for(const s of [-1,1]){
   peg(0x585f53,s*.765,1.27,zf+.828,.116,.125,9,Math.PI/2);
   peg(0xc9be91,s*.765,1.27,zf+.907,.085,.038,9,Math.PI/2);box(0x6a6956,s*.79,.955,zf+.89,.22,.28,.09);
  }
  for(let j=0;j<6;j++)box(0x676d5b,-.46+j*.18,1.476,zf+.37,.065,.02,.32);
  if(style===1){
   box(0x847f67,0,1.33,zb-.52,1.72,.19,1.06);
   for(const s of [-1,1])pipe(seam,[s*.79,1.45,zb+.10],[s*.79,1.48,zb-1.04],.044);
  }else if(style===0){
   for(const s of [-1,1])pipe(0x676452,[s*.69,roofY+.132,cz-.69],[s*.69,roofY+.132,cz+.41],.036);
   box(pine,.22,roofY+.209,cz-.10,.73,.15,.83);
  }else{
   box(trim,.55,1.55,zb-.17,.57,.61,.62);
   peg(0x747762,-.47,1.58,zb-.26,.24,.51,10,0,0,Math.PI/2);
  }
  B.at();
 }
 const park=[[-5.60,2.65,0x496b69,0,1.10],[5.6,3.06,0x666c61,1,.99],[-5.53,-3.86,0x7b614a,1,1.12],[5.63,-3.42,0x92714d,2,1.12],[-5.79,-9.16,0x5d6c6a,2,1.0],[5.77,-9.62,0x777457,0,1.03]];
 for(const [x,z,c,s,u] of park){floor(0x4e5048,x,.007,z,3.6,4.79,3);hub(x,z,c,s,u);}
 // Work area: usable bench height, drawer stops, open tool roll, a loose wheel and jack.
 for(const [x,z,sc] of [[5.43,7.25,1],[-6.7,-7.35,.85]]){
  B.at(x,.025,z,0,sc);
  box(pine,0,.942,0,2.55,.12,.93);box(0x8a6b4e,0,.989,0,2.56,.037,.938);
  for(const s of [-1,1])for(const v of [-1,1])box(iron,s*1.09,.447,v*.38,.098,.91,.095);
  box(pine,.63,.367,0,.82,.075,.77);
  box(0x586051,-.76,.634,.033,.84,.40,.76);
  for(let i=0;i<3;i++)box(0x788071,-.77,.52+i*.143,.425,.771,.108,.064);
  box(0x635741,-.08,1.015,.02,.64,.035,.41,0,-.15);
  for(let i=0;i<5;i++)pipe(0x969a85,[-.32+i*.09,1.08,-.17],[-.24+i*.087,1.073,.128],.015,6);
  peg(0x716858,.71,1.095,.064,.092,.186,8);pipe(iron,[.83,1.046,.05],[.80,1.17,.05],.023);
  peg(0x343a32,-1.62,.385,.25,.391,.205,14,Math.PI/2,.14,0);
  peg(0x6d705b,-1.62,.385,.366,.197,.083,12,Math.PI/2,.14,0);
  B.at();
 }
 box(0x716759,-5.4,.108,6.4,.73,.18,.48);box(0x9c7850,-5.43,.273,6.42,.144,.29,.17,0,0,-.31);
 // Inspection lamps paint the bevel on the back doors and show depth behind the crane.
 const backLight=new T.PointLight(0xffcf92,52,16,1.70);backLight.position.set(.0,5.72,-15.1);scene.add(backLight);
 sign('ハンターギルド',0,4.10,-12.96,3.95,.51);sign('車両区  /  01',-6.78,3.31,-16.61,2.25,.46);
 // A single rigid leaf, like the BOB hinge trial: the pivot stays at the jamb.
 // It swings into the workshop recess, outside the walk corridor, not across it.
 let leaf=null;
 const frame=workshopDoor;
 if(frame){
  const z=frame.z,x=frame.x-.15;
  box(0x4a4c40,x,1.12,z-.95,.35,2.24,.58);
  box(0x4a4c40,x,1.12,z+.95,.35,2.24,.58);
  box(0x615b45,x,2.25,z,.38,.27,2.48);
  box(0x272c28,x-1.33,1.12,z,.16,2.24,2.42);
  for(const side of [-1,1])box(0x525548,x-.61,1.06,z+side*.67,1.48,2.12,.12);
  box(0x867459,x-.58,.027,z,1.49,.041,1.33);
  glow(0xeeb674,x-.18,2.18,z,.17,.053,.44);
  box(0x9d7750,x+.19,2.13,z-.93,.029,.075,.37);
  const panel=new Batch();
  panel.box(0x31433c,0,1.06,.604,.12,2.10,1.208,0,0,0,3);
  panel.box(0x526253,.068,1.05,.60,.04,1.92,1.03,0,0,0,3);
  for(const y of [.24,.78,1.34,1.88]){
   panel.box(0x384b42,.095,y,.60,.05,.074,1.14,0,0,0,3);
   for(const v of [.09,1.08])panel.box(0x91724b,.129,y,v,.025,.046,.039,0,0,0,3);
  }
  for(const y of [.41,1.65])panel.cyl(0x887557,.026,y,.04,.066,.27,8,0,0,0,3);
  panel.box(0xa38860,.154,1.02,1.03,.12,.072,.18,0,0,0,3);
  leaf=panel.mesh(null,'Roka workshop hinged leaf');
  leaf.position.set(x+.05,.045,z-.61);
 }
 const mat=garageSurface(),em=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
 const a=B.mesh(mat,'Hearth shared garage • textured vault and industrial forms');a.geometry.setAttribute('color',a.geometry.getAttribute('pigment'));a.geometry.deleteAttribute('pigment');
 const b=E.mesh(em,'Hearth shared garage • working lamps and mezzanine');b.geometry.setAttribute('color',b.geometry.getAttribute('pigment'));b.geometry.deleteAttribute('pigment');b.geometry.deleteAttribute('surface');
 scene.add(a,b);
 if(leaf){
  leaf.material=mat;leaf.geometry.setAttribute('color',leaf.geometry.getAttribute('pigment'));leaf.geometry.deleteAttribute('pigment');scene.add(leaf);
 }
 let opening=0,last=null,wanted=false;
 return {triangles:(a.geometry.index.count+b.geometry.index.count+(leaf?.geometry.index.count??0))/3,
  workshopLeaf:leaf,
  updateDoor(t,pose){
   if(!leaf)return;
   const dt=last===null?0:Math.min(.07,Math.max(0,t-last));last=t;
   const distance=Math.hypot(pose.x-frame.x,pose.z-frame.z);
   // Hysteresis avoids opening and closing while standing on the boundary.
   wanted=distance<(wanted?2.55:2.02);
   opening=T.MathUtils.clamp(opening+(wanted?1:-1)*dt/(wanted?.58:.74),0,1);
   const eased=opening*opening*(3-2*opening),yaw=eased?-1.53*eased:0;
   if(yaw!==leaf.rotation.y)leaf.rotation.y=yaw;
  },
  dispose(){for(const o of [a,b,...(leaf?[leaf]:[])]){scene.remove(o);o.geometry.dispose();}mat.dispose();em.dispose();}};
}
