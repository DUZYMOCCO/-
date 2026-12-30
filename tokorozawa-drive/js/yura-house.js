import {house,wings} from './yura-site.js?v=47';

const dark='#422d26', edge='#241b19', beam='#70432b', lime='#fff8e4', glass='#303d3f';
const sides=[-1,1];

// All coordinates below use the building frame, facing the car park.
export function architecture(kit) {
  const {point,box,solid,tiles,sign,lantern,wood,shrub,glow,interior}=kit;
  // The roof stays level. The plinth, gate path and bottom of each post meet the sloping lot.
  const level=kit.ground(...house(0,0))+.09;
  const upper=point(house,level),base=point(house);
  const b=(x,y,z)=>{
    if(y>=2.6)return upper(x,y,z);
    const p=base(x,y+.09,z);
    p[1]+=(level+y-p[1])*Math.min(1,Math.max(0,(y-.22)/2.38));
    return p;
  };
  const block=(x,y,z,w,h,d,col)=>box(b,x,y,z,w,h,d,col);
  const post=(x,z,h=3.1,s=.22)=>box(b,x,h/2,z,s,h,s,'#80543a',wood);
  const plank=(x,y,z,w,h,col)=>box(b,x,y,z,w,h,.043,col,wood);
  const front=(x,y,z,w,h,col,lo=1,hi=1)=>solid.quad(b(x-w/2,y,z),b(x+w/2,y,z),
    b(x+w/2,y+h,z),b(x-w/2,y+h,z),col,lo,hi);

  function roof(p,x0,x1,z0,z1,eave,top,hip=0) {
    const mid=(x0+x1)/2, half=(x1-x0)/2, length=z1-z0;
    const run=Math.hypot(half,top-eave);
    // Slight lift at the corners of the eaves, a rounded tile lip, fascia and end caps.
    for(const side of sides) {
      const x=mid+side*half, dz=side>0 ? .016 : 0;
      const peak=(f)=>p(mid,top+dz,z0+hip+f*(length-2*hip));
      const low=(f,down=0)=>p(x,eave+.145*Math.pow(2*f-1,8)-down,z0+f*length);
      const n=Math.max(6,Math.round(length/.29));
      for(let j=0;j<n;j++) {
        const u=j/n,v=(j+1)/n;
        tiles.quad(low(u),low(v),peak(v),peak(u),'#afb6c0',side<0 ? .92 : 1.17,1.28,[j/4,0,(j+1)/4,run/1.08]);
        solid.quad(low(u,.18),low(v,.18),low(v),low(u),dark,.49,.96);
        solid.rod(low(u,.01),low(v,.01),.075,'#52555e',.075,6);
        solid.rod(low(u,.02),p(x+side*.1,low(u)[1]-p(0,0,0)[1]-.02,z0+u*length),.092,'#777b82',.073,7);
      }
      for(const f of [0,1]){
        solid.rod(low(f),peak(f),.123,'#373739',.115,7);
        if(!hip)solid.rod(low(f,.12),p(mid,top-.16,z0+f*length),.114,dark);
      }
    }
    box(p,mid,eave-.17,(z0+z1)*.5,x1-x0-.06,.105,length-.04,edge);
    if(hip)for(const f of [0,1]){
      const z=z0+length*f,k=z+(f?-hip:hip);
      tiles.quad(p(x0,eave+.14,z),p(x1,eave+.14,z),p(mid+.01,top,k),p(mid-.01,top,k),
        '#acb2b7',.88,1.15,[0,0,half*1.63,hip*.9]);
    }
    for(let k=0;k<3;k++)solid.rod(p(mid,top+.08*k,z0+hip-.15),p(mid,top+.08*k,z1-hip+.15),
      .15-k*.023,'#565961',.15-k*.023,8);
  }

  function gable(x0,x1,z,high,top) {
    const m=(x0+x1)/2;
    solid.quad(b(x0,high-.08,z),b(x1,high-.08,z),b(m+.01,top,z),b(m-.01,top,z),lime,.87,.67);
    block(m,high+.08,z,x1-x0,.13,.14,dark);
    for(const side of sides)solid.rod(b(m,top-.04,z),b(side<0?x0:x1,high,z),.094,beam);
    if(top-high>1.3){
      front(m,high+.27,z-.02,3.4,.84,edge);
      for(let i=-11;i<=11;i++)block(m+i*.145,high+.69,z-.055,.064,.84,.07,beam);
    }
  }

  for(const [name,x0,x1,z0,z1,eave,top] of wings){
    const mid=(x0+x1)/2,w=x1-x0,d=z1-z0;
    block(mid,(eave-.55)/2,(z0+z1)/2,w,eave+.55,d,lime);
    front(mid,eave-1.13,z0-.012,w,.96,lime,.89,.34);
    block(mid,.38,(z0+z1)/2,w+.065,1.16,d+.06,'#75523a');
    if(name.startsWith('gate')){
      for(const z of [z0,z1])post(x0,z,eave,.17);
      for(let z=z0;z<z1;z+=.165)box(b,x0-.061,.57,z,.095,1.08,.154,'#a5643b',wood);
      block(x0-.078,1.11,(z0+z1)/2,.14,.112,d,dark);
      block(x0-.078,2.91,(z0+z1)/2,.14,.14,d,dark);
      continue;
    }
    if(name==='lobby')continue;
    roof(b,x0-.78,x1+.78,z0-.89,z1+.89,eave,top);
    for(const z of [z0-.01,z1+.01])gable(x0,x1,z,eave,top-.05);
    for(const x of [x0,x1])for(const z of [z0,z1])post(x,z,eave,.15);
    if(eave>5){
      for(let x=mid-4.3;x<=mid+4.3;x+=4.3){
        if(x<x0+1.5 || x>x1-1.5)continue;
        front(x,eave-2.16,z0-.025,2.94,1.31,'#271e1b');
        for(let j=-8;j<=8;j++)block(x+j*.17,eave-1.51,z0-.07,.085,1.31,.09,'#6e4a3d');
      }
    }
  }

  // The side seen across the western parking bays. Lattice shutters, name board and low canopy.
  const side=(x,y,z)=>b(-19+z,y,8+x);
  solid.quad(side(0,5,-.02),side(26,5,-.02),side(26,5.8,-.02),side(0,5.8,-.02),lime,.97,.45);
  for(const z of [6.8,12,17.2,22.4]){
    box(side,z,4.65,-.05,3.27,1.3,.075,edge);
    for(let j=-10;j<=10;j++)box(side,z+j*.151,4.65,-.108,.09,1.31,.086,'#754132');
  }
  box(side,2.25,4.66,-.065,3.91,1.47,.12,dark);
  sign((x,y,z)=>side(-x,y,z),'cedar',-2.25,3.95,-.135,3.81,1.43);
  for(const [x,z] of [[1.1,-.35],[3.5,-.35]]){
    box(side,x,3.86,z,.33,.16,.32,dark);
    glow(side,x,4.68,-.18,3.2,3.9);
  }
  const lowRoof=(p,a,z,height,depth)=>{
    tiles.quad(p(a,height,-depth),p(z,height,-depth),p(z,height+.98,0),p(a,height+.98,0),
      '#b7bac1',.85,1.15,[0,0,(z-a)/1.12,depth/1.08]);
    box(p,(a+z)/2,height-.105,-depth,z-a,.2,.15,dark);
    box(p,(a+z)/2,height-.22,-depth/2,z-a,.08,depth,edge);
    for(let x=a;x<=z;x+=.3)solid.rod(p(x,height,-depth-.08),p(x,height,-depth+.14),.096,'#71717a',.094,7);
  };
  lowRoof(side,-.42,26.37,2.92,1.45);
  for(let i=0;i<10;i++){
    const x=1.25+i*2.54;
    if(interior)interior(side,x,.26,-.155,2.38,2.46,3.2,(i%5)/4);
    else{
      box(side,x,1.32,-.065,2.38,2.1,.04,glass);
      solid.quad(side(x-1.2,1.33,-.15),side(x+1.2,1.33,-.15),side(x+1.2,2.8,-.15),
        side(x-1.2,2.8,-.15),'#e7d5b8',1.03,.48);
      sign(side,'window',x,.26,-.112,2.38,1.07);
    }
    if(i%3===2)lantern(side,x-1,2.04,-.25);
    box(side,x-1.24,1.45,-.125,.145,2.9,.18,dark);
  }
  lowRoof((x,y,z)=>b(x,y,z+6),-8.23,10.53,3.21,3.18);
  lowRoof((x,y,z)=>b(x,y,z+8),-19.61,-8.15,3.02,1.52);
  for(let i=0;i<5;i++){
    const x=-18+i*2.13;
    if(interior)interior(b,x,.42,7.86,2.02,2.24,3.55,i/4);
    else{
      front(x,.42,7.94,2.02,2.21,glass,1.12,.6);
      sign(b,'window',x,.41,7.92,2.02,.83);
      front(x,1.24,7.87,2.01,1.53,'#d1b592',1.2,.66);
    }
    post(x-1.04,7.83,2.97,.13);
  }

  // Recessed front door, broad wooden columns and a four-sided roof over the covered porch.
  block(0,.075,1.8,7.45,.23,4.48,'#827869');
  for(let i=0;i<9;i++)for(let j=0;j<5;j++){
    block(-3.28+i*.82,.193,-.01+j*.805,.811,.014,.792,i%3===j%3?'#978d7e':'#918778');
  }
  front(0,.14,3.615,5.84,2.91,'#4f3729',1.08,.38);
  for(let i=0;i<3;i++)block(-.34,.012+i*.046,-.85+i*.34,6.4,.09,.4,'#ada697');
  for(const x of [-6.62,-4.63,4.6,6.57,8.55]){
    front(x,.18,3.57,1.89,2.68,glass,1.55,.53);
    sign(b,'window',x,.17,3.55,1.89,.99);
    front(x,1.16,3.535,1.89,1.66,'#dac6a6',1.07,.61);
    post(x-.97,3.5,3.13,.13);
  }
  for(const side of sides){
    const x=side*.95;
    plank(x,1.5,3.54,1.89,2.72,'#835a43');
    for(let i=0;i<2;i++)for(let j=0;j<2;j++){
      block(x-.32+i*.64,1.48+j*.59,3.49,.38,.34,.048,glass);
    }
    solid.rod(b(x*.23,1,3.41),b(x*.23,1.49,3.41),.025,'#d5bc8b');
    for(const z of [0,3.27])post(side*3.06,z,3.42,.36);
    block(side*3.06,3.11,1.62,.39,.35,4.6,dark);
    lantern(b,side*2.39,2.1,3.23);
  }
  block(0,3.06,0,6.4,.43,.45,'#513323');
  for(let i=0;i<14;i++)block(-3.62+i*.556,3.077,.97,.089,.116,3.96,'#5d412c');
  for(const x of [-3.06,3.06]){
    block(x,.217,.008,.405,.42,.412,'#413e39');
    block(x,2.87,.008,.49,.17,.48,beam);
    block(x,2.72,.008,.403,.126,.42,dark);
  }
  roof(b,-4.09,4.09,-1.08,4.14,3.33,4.84,1.72);
  // Small decorative gable over the hip, projecting beyond the first course of tiles.
  gable(-2.2,2.2,-.94,3.55,4.48);
  for(const side of sides){
    const x=side*2.36;
    tiles.quad(b(x,3.54,-1.21),b(x,3.54,-.51),b(0,4.6,.51),b(0,4.6,-1.21),
      '#c6c3bd',.84,1.22,[0,0,1.6,2.38]);
    solid.rod(b(x,3.56,-1.23),b(0,4.63,-1.23),.103,'#565962',.13,7);
    solid.rod(b(x,3.42,-1.2),b(0,4.49,-1.2),.088,dark);
  }
  solid.rod(b(0,4.66,-1.36),b(0,4.66,.58),.126,'#67676b',.126,8);
  front(0,3.36,-.95,4.1,.2,beam,.62,.97);
  glow(b,0,2.55,-.44,4.8,1.73);
  solid.rod(b(-2.98,2.92,-.19),b(2.98,2.92,-.19),.041,'#c0b297');
  const cloth=kit.cloth,uv=kit.uv.noren;
  for(let i=0;i<32;i++){
    const pt=(k,upper)=>{
      const t=k/32;
      return b(-1.66+4.4*t,upper?2.867:.37+.025*Math.sin(k*1.5),-.18-.1*Math.sin(t*15)*(upper ? .24 : 1));
    };
    const u=k=>uv[0]+(uv[2]-uv[0])*k/32;
    cloth.quad(pt(i,false),pt(i+1,false),pt(i+1,true),pt(i,true),'white',1+.16*Math.sin(i*1.3),.86,
      [u(i),uv[1],u(i+1),uv[3]]);
  }
  for(let i=0;i<=13;i++)block(-1.62+i*.33,2.88,-.18,.104,.155,.04,'#1c2646');
  sign(b,'notice',-2.03,1.12,3.34,.43,.9);
  // The small entrance board next to the step.
  block(2.19,.55,-2,.61,.51,.08,beam);
  front(2.19,.334,-2.053,.55,.43,'#f4e7cf');
  front(2.19,.63,-2.063,.5,.083,'#982d25');
  for(let j=0;j<4;j++)front(2.19,.4+j*.047,-2.063,.413,.013,'#866653');
  for(const x of [2,2.38])block(x,.23,-2,.06,.35,.06,dark);
  sign(b,'bath',-3.57,.41,-.23,.65,2.58);
  solid.rod(b(-3.96,0,-.21),b(-3.96,3.25,-.21),.027,'#dfdbcf');
  for(const x of [-6.8,-5.6,-4.84,2.43,3.51,4.31]) {
    shrub(...house(x,-.31),x>0 ? .72 : .82,x>0 ? .81 : .71+.19*Math.sin(x));
  }

  // The pruned pine and low garden lights immediately right of the indigo curtain.
  block(3.79,.056,-.78,4.22,.19,2.41,'#7b7469');
  block(3.77,.161,-.78,4.05,.04,2.25,'#5b503b');
  solid.rod(b(4.23,.1,-.64),b(4.03,2.9,-.82),.125,'#594231',.05,7);
  for(const [x,y,z,r] of [[3.38,1.24,-.61,.71],[4.7,1.49,-.7,.76],[3.99,1.93,-1.26,.68],
    [3.62,2.33,-.7,.66],[4.36,2.58,-.84,.58],[4.02,2.9,-.78,.67]]){
    solid.rod(b(4.12,y-.56,-.75),b(x,y+.14,z),.061,'#58402d',.03);
    shrub(...house(x,z),r,.44,y,'#38582b');
  }
  for(const x of [2.04,2.78,3.62,4.53,5.11])shrub(...house(x,-1.37),.58,.37+.15*Math.sin(x),.17,x<3?'#94432f':'#60772c');
  for(const x of [3.15,5.16]){
    block(x,.54,-1.96,.123,.95,.123,'#3b3d39');
    box(b,x,.95,-1.96,.146,.22,.146,'#ffffdf',kit.lit);
    block(x,1.1,-1.96,.21,.09,.21,'#43433e');
    glow(b,x,.95,-2.06,1.71,1.6);
  }

  // The old tiled gate stands separately, with a walkable passage, a cedar plaque and bicycle bays.
  const gate=(x,y,z)=>b(z,y,-4.625-x);
  roof(gate,-3.06,3.06,3.9,24.3,3.14,4.52,2.61);
  block(14.1,2.96,-4.625,19.5,.24,5.15,dark);
  for(const [lo,hi] of [[4.6,12],[15.8,23.6]]){
    for(let x=lo+.083;x<hi;x+=.161)plank(x,.58,-6.955,.151,1.06,'#bb8350');
    for(let i=0;i<=4;i++)post(lo+(hi-lo)*i/4,-6.96,3.08,.132);
    for(const y of [.12,1.08,2.99])block((lo+hi)/2,y,-6.98,hi-lo,.09,.09,dark);
    for(const x of lo<10?[lo+1.1,lo+3.6]:[hi-5.1,hi-2.25]){
      front(x,1.21,-6.96,1.35,1.28,edge);
      for(let j=-6;j<=6;j++)block(x+.1*j,1.85,-7.01,.043,1.31,.04,'#6b5141');
    }
  }
  for(const x of [12,15.8]){
    const dir=x<14?1:-1;
    post(x,-7,3.04,.22);post(x,-2.33,3.04,.23);
    for(let j=0;j<7;j++)block(x+.04*dir,.16+.145*j,-4.63,.115,.14,4.56,'#5a4233');
    for(let j=1;j<5;j++)post(x,-7+j*.93,2.88,.135);
    lantern(b,x,1.9,-7.18);
  }
  for(let i=0;i<13;i++){
    const z=-7.8+i*.71;
    block(13.9,.064,z,3.58,.076,.693,i%2?'#837965':'#8f8372');
    block(13.9,.106,z,1.4,.025,.696,i%2?'#b8ae9a':'#aaa38f');
  }
  block(13.9,2.61,-7.1,4.01,.21,.23,edge);
  for(const z of [-6.8,-5.25,-3.75,-2.48])block(13.9,2.74,z,3.72,.18,.18,beam);
  for(let i=0;i<32;i++)plank(10.18+i*.23,.77,1.748,.219,1.52,'#78553d');
  for(const x of [10.97,16.89])shrub(...house(x,.85),.99,1.93);
  block(13.9,.025,-7.96,3.62,.11,.59,'#797366');
  block(13.9,2.68,-7.24,2.31,.628,.106,'#69442d');
  for(const side of sides)solid.rod(b(13.9+side*1.12,2.41,-7.235),b(13.9+side*1.12,2.946,-7.235),.06,'#aa7132',.123,7);
  sign(b,'cedar',13.9,2.395,-7.305,2.26,.575);
  for(const x of [13.21,14.59])block(x,2.41,-7.33,.073,.178,.105,beam);
  for(const x of [12.68,15.12])lantern(b,x,2.18,1.57);
  for(const x of [10,17.41])shrub(...house(x,.33),1.12,2.21);
  sign(b,'cycle',15.81,1.19,-7.2,.65,.21);
  sign(b,'notice',11.09,1.23,-7.15,.7,.63);
  for(const x of [5.2,7.95,10.7,17.1,20,22.9]){
    solid.rod(b(x,0,-8),b(x,.74,-8),.062,'#ca452d',.049,8);
    solid.rod(b(x,.48,-8),b(x,.58,-8),.064,'#f6eedb');
  }
  for(const x of [24.8,26.3,28.6,30.2]) {
    front(x,1.34,-8.76,1.22,1.12,glass);
    for(let j=-3;j<=3;j++)block(x+j*.15,1.88,-8.81,.052,1.2,.05,dark);
  }
}
