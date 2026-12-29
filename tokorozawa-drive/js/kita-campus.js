// Street exterior of Tokorozawa Kita High School. GSI lot identifiers refer to
// the current 1 km bake only. Dimensions and planting are estimates; see CREDITS.
import {streetZ} from './avenue.js?v=40';

export const KITA_LOTS = new Set([
  1617,1618,1619,1620,1621,1622,1703,1704,1705,1706,1707,1708,1709,1710,
  1712,1713,1714,1715,1716,
]);
export const KITA_NAME='県立所沢北高等学校';
export const KITA_GATE=316;
export const kitaEdge=x=>streetZ(x)+8.57;
export function kitaTrees(){
  return [[304,29,1.24],[308.1,28.5,.9],[325,30.1,1.02],[331.4,29.4,1.08],
    [342,29.7,.96],[350,29,1.15],[379.3,31,1.15],[386,31.7,.98],
    [317,79,.87],[312,94,.79],[346,70,.82],[352,99,.95],
    ...Array.from({length:12},(_,i)=>[433+i*5.47,133+1.6*Math.sin(i*4.3),1.1+.21*Math.cos(i*3.9)]),
    ...Array.from({length:7},(_,i)=>[235+i*9.45,37.7+.8*Math.sin(i),.88+.16*Math.sin(5*i)]),
    ...Array.from({length:8},(_,i)=>[394+i*5.7,28+1.8*Math.cos(i),1+.19*Math.sin(3*i)])]
    .map(([x,z,h])=>[x,z,h,true]);
}

// Shared by the solids and their visual envelopes. +d follows the long axis.
const wings=[
  // x, z, width, depth, floors, yaw
  [299,84.5,12,77,3,0],[331.2,79,12,74,3,0],[365.4,76.6,19.2,86,3,0],
  [330,114.7,11,51,3,Math.PI/2],[316,58,6,19,2,Math.PI/2],
  [346,61.1,4.3,18,2,Math.PI/2],
  [323.1,149,11.9,36,2,.383],
];
const gym=[255.35,73.1,33.2,49.5,0,.384];
const dojo=[265,116.8,18.4,30,0,.384];
const gateLeft=KITA_GATE-5,gateRight=KITA_GATE+5;
const lineSpans=[[224,gateLeft],[gateRight,436]];
const bikeSpans=[[232,254],[256,279],[281,300]];
const beds=[[301,309.1,31.2],[323.5,333.4,30.8],[343,353.2,32.1]];
const pines=[309,322.25];
const point=([x,z,,,,yaw],u,d)=>[x+Math.cos(yaw)*u+Math.sin(yaw)*d,z-Math.sin(yaw)*u+Math.cos(yaw)*d];

export function kitaBounds(){
  const list=[];
  const solid=(minX,maxX,minZ,maxZ)=>list.push({id:'kita_'+list.length,kind:'solid',minX,maxX,minZ,maxZ});
  for(const w of [...wings,gym,dojo]){
    const [, ,width,depth,,yaw]=w;
    const steps=yaw && yaw!==Math.PI/2?Math.ceil(depth/2.8):1;
    for(let j=0;j<steps;j++){
      const d=-depth/2+j*depth/steps;
      const corners=[-width/2,width/2].flatMap(u=>[point(w,u,d),point(w,u,d+depth/steps)]);
      const x=corners.map(a=>a[0]),z=corners.map(a=>a[1]);
      solid(Math.min(...x),Math.max(...x),Math.min(...z),Math.max(...z));
    }
  }
  for(const [start,end] of lineSpans)for(let a=start;a<end;a+=5){
    const b=Math.min(a+5,end);
    solid(a,b,kitaEdge(b)-.11,kitaEdge(a)+.17);
  }
  for(const x of [gateLeft,gateRight])solid(x-.27,x+.27,kitaEdge(x)-.32,kitaEdge(x)+.34);
  solid(304.5,321.5,49.8,56);
  solid(306.84,318.76,40.65,49.8);
  solid(297.24,304.96,44.28,46.21);
  solid(325,356,36,42);
  for(const x of [334.35,341.65])solid(x-.12,x+.12,32.54,32.78);
  solid(313.5,318.5,33,38);
  for(const x of pines)solid(x-.8,x+.8,37,38.6);
  for(const [a,b,z] of beds)solid(a,b,z-.8,z+.8);
  solid(391,433,29.7,30.9);
  for(const x of [403,488])for(const z of [77.7,83.3])solid(x-.08,x+.08,z-.08,z+.08);
  for(const x of [412,470])for(const s of [-1,1])solid(x+s*3.06-.1,x+s*3.06+.1,42.3,44.1);
  for(const [a,b] of bikeSpans)solid(a,b,kitaEdge(b)+1.15,kitaEdge(a)+7.5);
  return list;
}

// Compile opaque geometry into one indexed buffer per distance/material group.
// Positions are in town metres; angled gym roofs and the stair rails use local rotations.
export function buildKitaCampus(T,parent,registry,ground,grit){
  const root=new T.Group();
  root.name='tokorozawa_kita';parent.add(root);
  const batches=new Map(), cube=new T.BoxGeometry(), crown=new T.IcosahedronGeometry(1,0);
  const ring=new T.TorusGeometry(.305,.029,4,10), cylinder=new T.CylinderGeometry(1,1,1,22);
  const color=new T.Color(),p=new T.Vector3(),n=new T.Vector3(),angles=new T.Euler(0,0,0,'YXZ');
  const q=new T.Quaternion();
  function batch(key){
    if(!batches.has(key))batches.set(key,{pos:[],normal:[],tint:[],idx:[]});
    return batches.get(key);
  }
  function emit(key,paint,x,y,z,w,h,l,yaw=0,rz=0,rx=0,geo=cube){
    const b=batch(key),start=b.pos.length/3;
    const v=geo.attributes.position,normal=geo.attributes.normal;
    color.set(paint);q.setFromEuler(angles.set(rx,yaw,rz,'YXZ'));
    for(let i=0;i<v.count;i++){
      p.fromBufferAttribute(v,i).set(p.x*w,p.y*h,p.z*l).applyQuaternion(q);
      n.fromBufferAttribute(normal,i).set(n.x/w,n.y/h,n.z/l).normalize().applyQuaternion(q);
      b.pos.push(x+p.x,y+p.y,z+p.z);
      b.normal.push(n.x,n.y,n.z);
      const s=n.y<-.5 ? .56 : 1;
      b.tint.push(color.r*s,color.g*s,color.b*s);
    }
    for(let i=0;i<(geo.index?.count??v.count);i++)b.idx.push(start+(geo.index?geo.index.getX(i):i));
  }
  // Small quads conform to the same DEM as the street, including the slope by the field.
  function patch(key,paint,x0,x1,z0,z1,dy){
    const b=batch(key),j=b.pos.length/3;
    color.set(paint);
    for(const [x,z] of [[x0,z0],[x0,z1],[x1,z1],[x1,z0]]){
      b.pos.push(x,ground(x,z)+dy,z);b.normal.push(0,1,0);
      b.tint.push(color.r,color.g,color.b);
    }
    b.idx.push(j,j+1,j+2,j,j+2,j+3);
  }
  const surfaces=[];
  function pave(paint,a,b,c,d,dy=.075,key='grounds'){
    if(key!=='paint')surfaces.push({a,b,c,d,dy});
    for(let x=a;x<b;x+=4)for(let z=c;z<d;z+=4)
      patch(key,paint,x,Math.min(x+4,b),z,Math.min(z+4,d),dy);
  }
  const cream='#e0cfb7',rim='#f2eee0',steel='#647075',glass='#475d68',stone='#c5c3b8';
  const y=ground(316,43)+.16;
  const body=(...args)=>emit('shell',...args), fine=(...args)=>emit('trim',...args);
  const close=(...args)=>emit('gate',...args);
  function frame(w){
    return (kind,col,u,h,d,width,height,depth,roll=0)=>{
      const [x,z]=point(w,u,d);
      emit(kind,col,x,y+h,z,width,height,depth,w[5],roll);
    };
  }
  // Recessed horizontal glazing with a high transom and concrete bay divisions.
  for(const [i,w] of wings.entries()){
    const [, ,width,depth,floors]=w,add=frame(w),height=floors*3.68;
    const E=i===2;
    add('shell',E?'#c9b99d':cream,0,(height-2.55)/2,0,width,height+2.55,depth);
    add('shell',E?'#918676':rim,0,height+.17,0,width+.85,.47,depth+.9);
    add('shell','#a6a297',0,height+.43,0,width-.4,.14,depth-.36);
    add('shell','#bdb5a7',0,height+1.35,depth*.31,5.8,1.8,4);
    add('shell',rim,0,height+2.31,depth*.31,6.08,.17,4.25);
    const count=Math.max(2,Math.round(depth/6.25)),span=depth/count;
    for(const side of [-1,1]){
      for(let j=0;j<count;j++){
        const d=(j+.5)*span-depth/2;
        add('shell',E?'#9c9588':rim,side*width/2,height/2,d-span/2+.17,.33,height,.32);
        for(let f=0;f<floors;f++){
          const h=1.97+3.68*f;
          const lit=(i*5+j*11+f*3+side)%7===1;
          add(lit?'light':'shell',lit?'#ffdfaa':glass,side*(width/2+.02),h,d,.08,1.91,span-.64);
          add('trim','#c7c7bc',side*(width/2+.088),h+.53,d,.11,.055,span-.6);
          for(let k=-1;k<=1;k++)add('trim','#cacdc6',side*(width/2+.08),h,d+k*(span-.62)/4,.076,1.94,.065);
        }
      }
      for(let f=0;f<floors;f++){
        const h=1.97+f*3.68;
        add('shell','#c0b49f',side*(width/2+.08),h-1.04,0,.29,.13,depth);
        if(i===0 && side===-1)continue;
        const front=width*.66;
        add('shell',glass,0,h,side*(depth/2+.025),front,1.84,.1);
        for(let j=-2;j<=2;j++)add('trim','#cccac1',j*front/6,h,side*(depth/2+.096),.065,1.88,.075);
        add('trim','#dce0d8',0,h+.52,side*(depth/2+.099),front,.066,.068);
        add('shell',rim,0,h-1,side*(depth/2+.095),front+.42,.14,.3);
      }
    }
  }
  for(const w of [gym,dojo]){
    const add=frame(w),h=w===gym?11.3:6.8,half=w[2]/2,l=w[3];
    add('shell','#c9beac',0,(h-2.55)/2,0,w[2],h+2.55,l);
    for(const s of [-1,1]){
      add('shell','#9aa9ab',0,h*.68,s*(l/2+.02),w[2]-.9,2.2,.09);
      for(let a=-half+.7;a<half;a+=3.25)add('trim',rim,a,h/2,s*l/2,.23,h,.38);
      add('shell','#c6cccc',s*half/2,h+.88,0,half+1.06,.46,l+1.04,-s*Math.atan(1.8/half));
      for(let a=-l/2;a<l/2;a+=3)add('trim','#8c9b9c',s*half/2,h+1.12,a,half+.93,.07,.06,-s*Math.atan(1.8/half));
    }
    for(let i=0;i<8;i++)add('shell','#c7c2b8',0,h+.1+i*.21,0,w[2]*(1-i/8),.23,l);
  }
  // Pale terracotta panel with paired diamonds, stepped parapet and the wide stair.
  const panelX=301.1,stair=312.8;
  body('#b9ac99',panelX,y+5.73,45.32,7.7,11.74,1.72);
  for(let f=0;f<3;f++){
    const h=y+1.88+f*3.68;
    for(const side of [-1,1]){
      const x=panelX+side*1.79;
      body('#b97757',x,h,44.43,3.18,3.11,.13);
      for(const k of [-1,1])close('#fff6de',x,h+k*.735,44.344,.86,.86,.058,0,Math.PI/4);
      for(let k=-1;k<2;k++)close('#94624d',x,h+k*1.05,44.36,3.18,.018,.012);
    }
    body('#ddd4c2',panelX,h-1.78,44.4,7.88,.42,.29);
  }
  for(let i=-2;i<=2;i++)body(rim,panelX+i*1.69,y+12.36,44.75,.46,1.92,.49);
  body(rim,panelX,y+13.4,44.75,8,.24,.52);
  body('#cbc2ae',stair,y+3.85,52.7,15.7,8.1,5.8);
  body(glass,stair,y+5.17,49.72,12.4,2.82,.15);
  for(let i=-5;i<=5;i++)close('#e8ebe5',stair+i*1.23,y+5.18,49.58,.085,2.83,.14);
  close(rim,stair,y+6.1,49.6,12.38,.09,.1);
  for(let j=-2;j<=2;j++){
    close('#d1d2c8',stair+j*1.2,y+4.85,49.47,.118,2.4,.095);
    close('#e9e4da',stair+j*1.2,y+6.05,49.49,1.22,.1,.09);
  }
  for(let i=-15;i<=15;i++)fine('#969991',stair+i*.49,y+8.53,49.85,.032,.96,.032);
  fine('#888980',stair,y+9,49.85,14.79,.052,.064);
  body('#e5decd',stair,y+6.87,49.05,13.2,.32,2.1);
  body('#d4cdbc',stair,y+3.42,48.72,12.4,.52,2.5);
  const rise=3.68/22;
  for(let j=0;j<22;j++){
    const z=40.795+j*.31,h=(j+1)*rise;
    close(j%4?'#989e85':'#a5ac97',stair,y+(h-.27)/2,z,11.7,h+.27,.32);
    close('#ecdfbd',stair,y+h,z-.134,11.69,.028,.054);
  }
  for(const x of [stair-5.8,stair,stair+5.8]){
    body('#b5b3a6',x,y+2,44.1,.31,1.96,7.82,0,0,-Math.atan(3.68/6.82));
    fine(rim,x,y+3.09,44.1,.36,.085,7.93,0,0,-Math.atan(3.68/6.82));
    fine('#c5c1b5',x,y+4.19,48.69,.32,1.15,2.52);
  }
  for(const x of [305.2,306.1,319.4,320.4]){
    for(let j=0;j<5;j++)emit('trim',j%2?'#345a36':'#204834',x,y+1.35+j*1.26,45.1,
      1.1-.16*j,2.35-.15*j,.96-.14*j,j,0,0,crown);
  }
  // Two-storey office frontage and projecting entrance canopy.
  body('#e0cdb3',340.5,y+3.34,39.42,31,8.18,6.52);
  body(rim,340.5,y+7.51,39.38,31.9,.41,7.53);
  for(let f=0;f<2;f++)for(let j=0;j<5;j++){
    const x=328.1+6.2*j,h=y+1.91+3.66*f;
    if(j===2 || (j===4 && f))emit('light','#ffda9d',x,h,36.07,5.55,1.96,.19);
    else body('#526774',x,h,36.07,5.55,1.96,.19);
    for(let k=-1;k<=1;k++)fine('#cbd0c9',x+1.37*k,h,35.95,.064,1.99,.064);
    fine('#afb9ba',x,h+.56,35.95,5.54,.065,.06);
    body(rim,x-3,h-.11,36.01,.34,3.7,.36);
  }
  for(let f=0;f<2;f++){
    const h=y+1.9+3.66*f;
    emit('light','#ffe4b4',324.95,h,39.15,.14,1.94,4.65);
    fine('#999e9a',324.83,h+.48,39.15,.11,.064,4.62);
    for(let j=-1;j<2;j++)fine(rim,324.84,h,39.15+j*1.16,.095,1.96,.062);
  }
  for(let i=0;i<3;i++)emit('light','#ffdc9c',stair+(i-1)*3.74,y+5.46,49.637,3.57,.053,.056);
  body('#596369',338,y+1.43,35.84,5.4,2.96,.39);
  for(let j=-2;j<=2;j++)fine(rim,338+1.24*j,y+1.44,35.62,.082,2.92,.09);
  body('#dddad1',338,y+3.34,34.23,8.6,.38,4.01);
  for(const x of [334.35,341.65])body('#c3bdb4',x,y+1.54,32.66,.24,3.65,.24);
  // Entrance drive, garden court, lawn, and shelter paving.
  pave('#adaeaa',300,355,25.2,55,.12);
  pave('#778b47',355,378,25.2,34,.096);
  pave('#688744',379,394,25,123,.084);
  pave('#83945a',394,436,25,33,.08);
  // A short apron joins the sidewalk, not a gap exposing the aerial texture.
  pave('#c6bca8',310,322,24.7,25.4,.152,'gate');
  pave('#7c9053',305,325,61,108);
  pave('#81945e',337,355,64,109);
  pave('#b3ab9c',230,300,27,36.8);
  for(let j=0;j<6;j++)pave('#c0b493',310+j*2,311.9+j*2,25.32,28.6,.14,'gate');
  // Low evergreen beds with coping, inset behind the two gate leaves.
  for(const [a,b,z] of beds){
    const gy=ground((a+b)/2,z)+.12;
    fine('#909181',(a+b)/2,gy+.17,z,b-a,.38,1.6);
    fine('#d5d1bc',(a+b)/2,gy+.38,z,b-a+.12,.12,1.7);
    for(let x=a+.32;x<b;x+=.63){
      const j=Math.round(x*5);
      fine(['#536b2e','#4c793c','#487836'][j%3],x,gy+.74,z,.71,.62+.12*Math.sin(x*13),.84,x,0,0,crown);
      for(let k=0;k<3;k++)
        close(k===1?'#66883d':'#7e9d49',x+Math.sin(k+x)*.3,gy+.9+.13*Math.sin(j+k),z-.51,.28,.21,.29,k,0,0,crown);
    }
  }
  // A small abstract bronze sculpture and clipped hedge in the turning circle.
  const cy=ground(KITA_GATE,35.5)+.12;
  close('#b6b3a3',316,cy+.18,35.5,2.55,.37,2.55,0,0,0,cylinder);
  close('#5b7742',316,cy+.57,35.5,2.43,.61,2.43,0,0,0,cylinder);
  for(let j=0;j<32;j++){
    const a=j*Math.PI/16;
    close(['#3c652e','#547630','#69913d'][j%3],316+2.19*Math.cos(a),cy+.83,35.5+2.19*Math.sin(a),.47,.32,.45,a,0,0,crown);
  }
  close('#898478',316,cy+1.22,35.5,1.1,1.04,1.1);
  close('#a9a293',316,cy+1.76,35.5,1.32,.14,1.32);
  for(const s of [-1,1]){
    close('#425950',316+s*.43,cy+2.68,35.5,.23,1.95,.29,.1,-s*.49);
    close('#4c6a60',316+s*.97,cy+3.85,35.5,.135,1.13,.18,.1,-s*.76);
  }
  // Two small pruned pines behind the turning circle.
  for(const x of pines){
    const z=37.8,h=ground(x,z);
    fine('#b7ae95',x,h+.35,z,.88,.49,.88,0,0,0,cylinder);
    close('#564638',x,h+.607,z,.78,.04,.78,0,0,0,cylinder);
    fine('#5f4834',x,h+2.25,z,.23,4.53,.22);
    for(let j=0;j<6;j++){
      const side=j%2?1:-1;
      fine('#634833',x+side*.49,h+2+j*.52,z,.12,1.46,.14,0,-side*1.2);
      for(let k=0;k<4;k++){
        const a=k*1.57+j;
        for(let l=0;l<8;l++){
          const t=2.4*l+j;
          close(['#416832','#315829','#4b752d','#588338'][l%4],
            x+side*(1.25-.13*j)+.55*Math.cos(a)+.76*Math.cos(t),
            h+2.38+j*.53+.18*Math.cos(a)+.18*Math.sin(t*3.2),
            z+.62*Math.sin(a)+.72*Math.sin(t),.34,.18,.32,t,0,0,crown);
        }
        fine(k%2?'#31552d':'#426633',x+side*(1.25-.13*j)+.55*Math.cos(a),
          h+2.31+j*.53+.18*Math.cos(a),z+.62*Math.sin(a),.89,.45,.83,a,0,0,crown);
      }
    }
  }
  // Street fence with the same breaks as the collision volumes.
  for(const [start,end] of lineSpans){
    for(let a=start;a<end;a+=2.6){
      const b=Math.min(end,a+2.6),x=(a+b)/2,z=kitaEdge(x),gy=ground(x,z);
      body('#c1beb3',x,gy+.12,z,b-a,.56,.2,.0132);
      fine('#57836f',a,gy+1.07,kitaEdge(a),.079,1.92,.088);
      fine('#80a58e',x,gy+1.96,z,b-a,.065,.065,.0132);
      if(x>300 && x<333)continue;
      for(let j=0;j<6;j++)close('#769780',a+(b-a)*(j+.5)/6,gy+1.13,z,.026,1.58,.026);
    }
  }
  for(const [a,b] of [[300,gateLeft],[gateRight,333]]){
    const x=(a+b)/2,z=kitaEdge(x),gy=ground(x,z);
    body('#c7cec5',x,gy+.65,z,b-a,1.6,.33,.0132);
    body('#ebe9dc',x,gy+1.49,z,b-a+.07,.1,.39,.0132);
    for(let j=a+.82;j<b;j+=.89)close('#a5ada8',j,gy+.77,kitaEdge(j)-.169,.014,1.37,.023);
    for(let j=0;j<3;j++)close('#a7b0ab',x,gy+.36+j*.41,z-.167,b-a,.017,.02,.0132);
  }
  for(const x of [gateLeft,gateRight]){
    const z=kitaEdge(x),gy=ground(x,z);
    body('#ced3c9',x,gy+.78,z,.63,1.93,.67);
    fine('#f2f2e6',x,gy+1.765,z,.68,.095,.7);
    for(let i=0;i<7;i++)close('#628570',x+(x<316 ? .4 : -.4),gy+.83,z+.3+i*.13,.15,1.53,.086);
  }
  const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=128;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#383e3d';ctx.fillRect(0,0,1024,128);
  ctx.strokeStyle='#a5997c';ctx.lineWidth=5;ctx.strokeRect(6,6,1012,116);
  ctx.fillStyle='#f6f1dc';ctx.font='bold 79px "Yu Mincho","MS Mincho",serif';
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('埼玉県立所沢北高等学校',512,68,980);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;registry.push(map);
  const plaque=new T.Mesh(new T.PlaneGeometry(4.04,.55),new T.MeshBasicMaterial({map}));
  const signZ=kitaEdge(308.48);
  plaque.name='kita_sign';plaque.position.set(308.48,ground(305.5,kitaEdge(305.5))+1.053,signZ-.197);
  plaque.rotation.y=Math.PI+.0132;root.add(plaque);
  // Light corrugated cycle shelters. The row has a few empty bays.
  for(const [a,b] of bikeSpans){
    const x=(a+b)/2,z=kitaEdge(x)+3.54,gy=ground(x,z);
    body('#8c9997',x,gy+2.48,z,b-a,.13,5.4,.013,0,.073);
    body('#576365',x,gy+2.56,z-2.7,b-a,.18,.1,.013);
    for(let j=a+.4;j<b;j+=3.5){
      fine(steel,j,gy+1.13,z+.6,.095,2.76,.095);
      fine(steel,j,gy+2.29,z,.089,.115,5.46,0,0,.073);
    }
    for(let j=a+.84;j<b-.3;j+=1.19){
      if(Math.sin(j*78)<-.45)continue;
      const d=z-.64+.21*Math.sin(j),bikeY=ground(j,d)+.11;
      const paint=['#405055','#aebfba','#a27353','#627684'][Math.floor(j)%4];
      for(const side of [-1,1]){
        close('#273032',j+side*.155,bikeY+.324,d+side*.57,1,1,1,1.3,0,0,ring);
        close(paint,j+side*.078,bikeY+.48,d+side*.31,.048,.058,.72,.257,0,side*.56);
      }
      close(paint,j+.085,bikeY+.585,d+.32,.042,.64,.04,.257,0,.12);
      close(steel,j+.16,bikeY+.54,d+.52,.048,.062,.64,.257,0,.87);
      close(paint,j,bikeY+.73,d,.047,.046,.86,.257);
      close(steel,j-.14,bikeY+.73,d-.52,.039,.8,.043,.257,0,.12);
      close('#303337',j-.14,bikeY+1.12,d-.57,.54,.05,.048,.257);
      close('#262526',j+.07,bikeY+.9,d+.32,.23,.094,.29,.257);
    }
  }
  // The ground slopes east. Keep markings on that surface, away from the avenue.
  // The neighbouring houses on the avenue extend as far as z=36.
  pave('#c0a279',394,436,33,37,.117);
  pave('#c0a279',394,498,37,129,.117);
  for(const z of [39,122])pave('#f2ead3',401,490,z,z+.143,.158,'paint');
  for(const x of [401,445.5,490])pave('#f2ead3',x,x+.145,39,122,.159,'paint');
  for(const x of [403,488]){
    const gy=ground(x,80.5);
    for(const z of [77.7,83.3])body('#efeadd',x,gy+4.78,z,.14,10,.14);
    body('#f4f0e4',x,gy+3,80.5,.14,.14,5.76);
  }
  for(let x=391;x<=434;x+=7){
    const z=kitaEdge(x)+5.9;
    body('#667979',x,ground(x,z)+5.2,z,.172,10.7,.172);
    if(x<433)fine('#5e726e',x+3.5,ground(x,z)+10.37,z,7,.048,.048,.012);
  }
  // A fine net between the roadside posts. The mesh is alpha-tested and vanishes at distance.
  const netCanvas=document.createElement('canvas');netCanvas.width=netCanvas.height=64;
  const netCtx=netCanvas.getContext('2d');netCtx.fillStyle='#425e53';
  netCtx.fillRect(0,0,3,64);netCtx.fillRect(0,0,64,3);
  const netMap=new T.CanvasTexture(netCanvas);
  netMap.colorSpace=T.SRGBColorSpace;netMap.wrapS=netMap.wrapT=T.RepeatWrapping;
  netMap.repeat.set(168,40);registry.push(netMap);
  const net=new T.Mesh(new T.PlaneGeometry(42,10),new T.MeshBasicMaterial({
    map:netMap,side:T.DoubleSide,alphaTest:.3,alphaToCoverage:true
  }));
  net.name='kita_field_net';net.rotation.y=.012;
  net.position.set(412,ground(412,30)+5.34,kitaEdge(412)+5.9);root.add(net);
  // Painted training goals at the edge of the pitch.
  for(const x of [412,470]){
    const h=ground(x,44);
    body('#fffde7',x,h+2.26,44,6.3,.13,.13);
    for(const s of [-1,1]){
      body('#fffde7',x+s*3.06,h+1.12,44,.13,2.28,.13);
      fine('#c6c5ba',x+s*3.06,h+1.12,43.17,.086,2.84,.088,0,0,.65);
    }
  }
  for(let j=0;j<48;j++){
    const a=(j+.5)*Math.PI/24,x=445.5+8.5*Math.cos(a),z=80.5+8.5*Math.sin(a);
    fine('#fff7e1',x,ground(x,z)+.17,z,1.14,.022,.135,Math.PI*.5-a);
  }
  const materials=new Map(),meshes=new Map();
  for(const [key,b] of batches){
    const geom=new T.BufferGeometry();
    for(const [attr,data] of [['position',b.pos],['normal',b.normal],['color',b.tint]])
      geom.setAttribute(attr,new T.Float32BufferAttribute(data,3));
    geom.setIndex(b.idx);geom.computeBoundingSphere();
    const mat=key==='light'?new T.MeshBasicMaterial({vertexColors:true}):new T.MeshLambertMaterial({vertexColors:true});
    if(key==='grounds'){
      const uv=[];
      for(let i=0;i<b.pos.length;i+=3)uv.push(b.pos[i]/8.1,b.pos[i+2]/8.1);
      geom.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      mat.map=grit;
      mat.color.setScalar(1.74);
    }
    const m=new T.Mesh(geom,mat);
    m.name='kita_'+key;m.castShadow=key==='shell';m.receiveShadow=true;
    root.add(m);materials.set(key,mat);meshes.set(key,m);
  }
  for(const geo of [cube,crown,ring,cylinder])geo.dispose();
  function time(preset){
    for(const [key,m] of materials){
      if(key==='light')m.color.set(preset.isDay?'#415e78':'#ffdcaa');
      else m.emissive.set(preset.isDay?'#000000':preset.id==='night'?'#17171b':'#251e1a');
    }
    plaque.material.color.set(preset.isDay?'#ffffff':'#e9d2a7');
  }
  function update(x,z){
    const d=Math.hypot(x-316,z-37);
    meshes.get('trim').visible=d<252;
    meshes.get('gate').visible=d<144;
    plaque.visible=d<170;
    net.visible=Math.hypot(x-412,z-30)<94;
  }
  update(0,0);
  function surface(x,z){
    let lift=0;
    for(const area of surfaces){
      if(x>=area.a && x<=area.b && z>=area.c && z<=area.d)lift=Math.max(lift,area.dy);
    }
    return ground(x,z)+lift;
  }
  return {update,time,surface};
}
