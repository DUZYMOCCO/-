// 炉ノ窪・北の坂 — painted geometry for the compact terrain north of the old gate.
// Everything is appended to the existing old-town paint batch: no new draw call,
// no lamp, no emissive surface (paint kinds stay ≤ 3 so nothing glows at night).
import {rng,heightAt,TAU} from './world.js';
import {rock} from './geometry.js';
import {EAST_PATH,WEST_PATH,PATH_LENGTH,pathPoint,LANDMARKS,OUTCROPS,TULIP_BED,TULIP_BLOOMS,tulipPoint} from './hearth-outskirts.js';

const slate=[0x6b7480,0x7a838f,0x59616b,0x858c96,0x4f5760,0x737a83];
const slateWarm=[0x6e5d55,0x77675d,0x695a52];
const slateMoss=[0x66705f,0x5c6759,0x6e765f];
const scrap=[0x8b4a32,0x9a6238,0x6d777d,0x555d63,0x7a3c2a,0x5d6a67,0x8e5d3d];
const masonry=[0x827971,0x756e6a,0x8b7e71,0xa08d78,0x726b68,0x847469];
const moss=0x66725a,dust=0x9b8e7d;
const ridgeGround=[0x5e6a4d,0x6a6e54,0x776d56,0x83745c,0x566049,0x6f6a52];
const ridgeStone=[0x8b8176,0x776f66,0x968b7d,0x6d665e];
function faceAt(b,tint,kind,pts){b.face(tint,kind,...pts)}
function ground(x,z){return heightAt(x,z)}

// Thin, broken flagstones carried on north from the old high street into the gate.
function oldStreetTail(b,rand){
  const pavers=[0x94877a,0xa59885,0x8d857b,0x9e8d7a,0xad9e88,0x8b8275];
  for(let row=0;row<5;row++){
    const z=-33.15-row*1.17,density=.68-row*.11;
    for(let c=-3;c<=3;c++){
      const x=c*1.42+(row%2?.68:0),edge=Math.abs(x);
      if(rand()>(edge>2.5?density+.16:density)+.14*Math.sin(row*.67+c*.27))continue;
      const a=x+.065*rand(),d=z+rand()*.12,w=1.11+.23*rand(),l=.91+.17*rand(),clip=.12+.21*rand();
      const pt=(px,pz)=>[px,ground(px,pz)+.04,pz];
      faceAt(b,pavers[(rand()*6)|0],3,[pt(a,d),pt(a,d+l-clip),pt(a+clip,d+l),pt(a+w,d+l-.035),pt(a+w-.035,d+.075)]);
    }
  }
}

// East bench: uneven slate slabs, half-buried scrap plates and small debris.
function slateBench(b,rand){
  const len=PATH_LENGTH.slate;
  for(let s=1.4;s<len-1.3;s+=.36){
    for(const base of [-2.66,-1.8,-.95,-.1,.75,1.6,2.45]){
      const lat=base+(rand()-.5)*.26;
      if(Math.abs(lat)>2.78||rand()<.2)continue;
      const p=pathPoint('slate',s+(rand()-.5)*.2,lat);
      const nx=p.tz,nz=-p.tx,w=.48+rand()*.4,l=.5+rand()*.44,a=(rand()-.5)*.6,ca=Math.cos(a),sa=Math.sin(a);
      const pt=(u,v)=>{const uu=u*ca-v*sa,vv=u*sa+v*ca,x=p.x+p.tx*uu+nx*vv,z=p.z+p.tz*uu+nz*vv;return [x,ground(x,z)+.048+.026*rand(),z]};
      const roll=rand(),tint=roll<.14?slateWarm[(rand()*3)|0]:roll<.22?slateMoss[(rand()*3)|0]:slate[(rand()*6)|0];
      faceAt(b,tint,rand()<.7?0:3,[pt(-l*.44,-w*.42),pt(l*.08,-w*.5),pt(l*.5,-w*.3),pt(l*.4,w*.44),pt(-l*.36,w*.5)]);
    }
  }
  // Rusted sheet scrap pressed into the bench, some folded over one edge.
  for(let i=0;i<38;i++){
    const s=2.2+rand()*(len-4.4),lat=(rand()*2-1)*2.9,p=pathPoint('slate',s,lat);
    const nx=p.tz,nz=-p.tx,w=.5+rand()*.62,l=.42+rand()*.55,a=(rand()-.5)*1.5,ca=Math.cos(a),sa=Math.sin(a),fold=rand()<.34;
    const pt=(u,v,up)=>{const uu=u*ca-v*sa,vv=u*sa+v*ca,x=p.x+p.tx*uu+nx*vv,z=p.z+p.tz*uu+nz*vv;return [x,ground(x,z)+.06+up,z]};
    const tint=scrap[(rand()*scrap.length)|0];
    if(fold){
      faceAt(b,tint,1,[pt(-l*.5,-w*.5,0),pt(l*.42,-w*.46,0),pt(l*.5,w*.4,0),pt(0,.02,0)]);
      faceAt(b,tint,1,[pt(0,.02,0),pt(l*.5,w*.4,0),pt(l*.34,w*.52,.2+.18*rand()),pt(-l*.2,w*.44,.12)]);
    }else faceAt(b,tint,1,[pt(-l*.5,-w*.46,0),pt(l*.46,-w*.5,0),pt(l*.5,w*.36,0),pt(-l*.32,w*.5,0),pt(-l*.52,w*.08,0)]);
  }
  // Larger loose debris stays on the shoulders, like the rubble on the old street.
  const avoid=[LANDMARKS.slateStack,LANDMARKS.scrapCart];
  for(let i=0;i<74;i++){
    const s=1.8+rand()*(len-3.6),side=rand()<.5?-1:1,lat=side*(2.7+rand()*.7),p=pathPoint('slate',s,lat);
    if(avoid.some(o=>Math.hypot(o.x-p.x,o.z-p.z)<1.35))continue;
    const y=ground(p.x,p.z),roll=rand();
    if(roll<.42)b.box(scrap[(rand()*scrap.length)|0],p.x,y+.09+rand()*.06,p.z,.26+rand()*.32,.07+rand()*.08,.24+rand()*.3,rand()*.4,rand()*3,rand()*.4,1);
    else if(roll<.78)b.box(slate[(rand()*6)|0],p.x,y+.1+rand()*.05,p.z,.34+rand()*.36,.12+rand()*.14,.28+rand()*.3,rand()*.5,rand()*3,rand()*.5,0);
    else b.box(slate[(rand()*6)|0],p.x,y+.26,p.z,.09+rand()*.06,.42+rand()*.36,.44+rand()*.34,rand()*.3,rand()*3,(rand()-.5)*.46,0);
  }
  // Slate fins standing along the foot of the cut wall on the uphill side.
  for(let s=3.4;s<len-3.4;s+=.9){
    if(rand()<.22)continue;
    const lat=-(3.15+rand()*.55),p=pathPoint('slate',s,lat),y=ground(p.x,p.z);
    const tint=rand()<.25?slateWarm[(rand()*3)|0]:slate[(rand()*6)|0];
    b.box(tint,p.x,y+.16+rand()*.1,p.z,.1+rand()*.07,.48+rand()*.5,.42+rand()*.46,(rand()-.5)*.3,Math.atan2(p.tx,p.tz)+rand()*.7,(rand()-.5)*.34,0);
  }
}

// West ridge: worn earth track, moss and leaf litter, small stones and roots.
function ridgeTrack(b,rand){
  const len=PATH_LENGTH.ridge;
  for(let s=1.2;s<len-.9;s+=.5){
    for(const base of [-1.9,-.7,.6,1.8]){
      const lat=base+(rand()-.5)*.5;
      if(Math.abs(lat)>2.55||rand()<.34)continue;
      const p=pathPoint('ridge',s+(rand()-.5)*.24,lat);
      const nx=p.tz,nz=-p.tx,w=.42+rand()*.44,l=.44+rand()*.46,a=(rand()-.5)*.7,ca=Math.cos(a),sa=Math.sin(a);
      const pt=(u,v)=>{const uu=u*ca-v*sa,vv=u*sa+v*ca,x=p.x+p.tx*uu+nx*vv,z=p.z+p.tz*uu+nz*vv;return [x,ground(x,z)+.04+.015*rand(),z]};
      faceAt(b,ridgeGround[(rand()*ridgeGround.length)|0],3,[pt(-l*.46,-w*.42),pt(l*.24,-w*.5),pt(l*.5,w*.14),pt(l*.1,w*.5),pt(-l*.44,w*.34)]);
    }
  }
  // Packed worn strip down the middle of the track.
  for(let s=1.6;s<len-1.4;s+=.86){
    const p=pathPoint('ridge',s,0),nx=p.tz,nz=-p.tx;
    const pt=(u,v)=>{const x=p.x+p.tx*u+nx*v,z=p.z+p.tz*u+nz*v;return [x,ground(x,z)+.05,z]};
    faceAt(b,rand()<.5?0x71614d:0x796853,3,[pt(-.42,-.34),pt(.4,-.38),pt(.44,.32),pt(-.38,.36)]);
  }
  // Stones and root humps on the shoulders.
  for(let i=0;i<58;i++){
    const s=1.6+rand()*(len-3.2),side=rand()<.5?-1:1,lat=side*(2.3+rand()*1.0),p=pathPoint('ridge',s,lat);
    const y=ground(p.x,p.z),roll=rand();
    if(roll<.5)b.box(ridgeStone[(rand()*4)|0],p.x,y+.1,p.z,.26+rand()*.34,.16+rand()*.14,.22+rand()*.3,rand()*.3,rand()*3,rand()*.3,0);
    else if(roll<.82)b.box(0x4f4438,p.x,y+.09,p.z,.6+rand()*.6,.12+rand()*.07,.13+rand()*.08,0,rand()*3,0,2);
    else b.box(ridgeGround[(rand()*ridgeGround.length)|0],p.x,y+.075,p.z,.5+rand()*.4,.14,.36+rand()*.3,0,rand()*3,0,3);
  }
}

// The broken churchyard wall beside the east fork.
function gateWall(b,rand){
  const y0=ground(6.3,-32),cols=[[6.22,-32.55,2.05],[6.42,-31.15,1.25]];
  for(const [cx,cz,top] of cols){
    for(let row=0;row<6;row++){
      const z=cz+(row-2.5)*.42,t=1-Math.abs(row-2.5)/2.9,h=top*(.36+.64*t);
      const rows=Math.max(1,Math.floor(h/.42));
      for(let j=0;j<rows;j++){
        const worn=j===rows-1,x=6.3+(z+32)*.1+(rand()-.5)*.06;
        b.box(masonry[(rand()*6)|0],x,y0+j*.42+.21,z,.72+(rand()-.5)*.1,.42,.408,0,(rand()-.5)*.05,(rand()-.5)*.04,3);
        if(worn&&rand()<.55)b.box(moss,x,y0+j*.42+.43,z,.5,.035,.3,0,rand(),0,3);
        if(j%2===1&&row<5)b.box(masonry[(row+j)%6],x+.3,y0+j*.42+.23,z+.12,.06,.35,.4,0,0,0,3);
      }
    }
  }
  // Loose cap stones and dust at the broken end.
  b.box(masonry[1],6.05,y0+.18,-30.55,.7,.28,.6,.12,.3,.1,3);
  b.box(dust,6.42,y0+.08,-30.35,.8,.14,.7,.05,.5,0,3);
  for(let i=0;i<7;i++)b.box(masonry[i%6],5.5+rand()*1.7,y0+.1+rand()*.08,-33.1-rand()*.9,.24+rand()*.34,.16+rand()*.15,.22+rand()*.3,rand()*.5,rand()*3,rand()*.3,3);
}

// A tiny tended tulip bed in the lee of the broken churchyard wall. Everything
// is appended to the same painted batch: no collider, lamp, marker or route.
// The west course of the reused stone border tucks under the wall's east face,
// so the patch stays hidden from the gate approach and is found by rounding the
// broken end.
function churchyardTulips(b){
  const rand=rng(905173);
  const red=[0xa9404b,0xb34b54,0x9b3946],pink=[0xc2676f,0xcc7379,0xb75a65],
    edge=[0xe8b9ad,0xf0cabe,0xd9a89d],cream=[0xe7d7b0,0xefe2c3,0xdcc9a2],
    stem=[0x5a6f4d,0x64784f],leaf=[0x5e7751,0x556c48,0x6a8158],
    soil=[0x2b251f,0x332a22,0x241f1a],stone=[0x887d72,0x766e68,0x93867a,0x6f6862,0x9d8b76];
  const world=(u,v)=>{const p=tulipPoint(u,v);return {x:p.x,z:p.z,y:heightAt(p.x,p.z)}};
  // Churned, freshly watered soil, darker through the middle.
  const rim=[[-.25,-.40],[.23,-.42],[.26,-.05],[.24,.40],[-.22,.41],[-.27,.02]];
  b.face(soil[0],3,...rim.map(([u,v])=>{const p=world(u,v);return [p.x,p.y+.022,p.z]}));
  const wet=[[-.16,-.27],[.14,-.29],[.18,.02],[.15,.30],[-.12,.30],[-.19,.01]];
  b.face(soil[2],3,...wet.map(([u,v])=>{const p=world(u,v);return [p.x,p.y+.026,p.z]}));
  // Reused flat stones, low and irregular.
  const border=[[-.30,-.36],[-.31,-.14],[-.29,.08],[-.30,.30],[-.08,.44],[.14,.42],[.28,.31],[.29,.08],[.28,-.17],[.13,-.42],[-.10,-.43]];
  for(const [u,v] of border){
    const p=world(u,v),w=.17+rand()*.09,d=.10+rand()*.05,h=.045+rand()*.035;
    b.box(stone[(rand()*stone.length)|0],p.x,p.y+h*.35,p.z,w,h,d,(rand()-.5)*.12,TULIP_BED.yaw+(rand()-.5)*.5,(rand()-.5)*.12,3);
  }
  // A handful of narrow leaves, laid before the stems and cups.
  const leafAt=(u,v,a,len,wide)=>{
    const p=world(u,v),y=p.y+.02,tx=Math.cos(a)*len,tz=Math.sin(a)*len;
    const sx=-Math.sin(a)*wide,sz=Math.cos(a)*wide,tint=leaf[(rand()*leaf.length)|0];
    const tip=[p.x+tx,y+.035+rand()*.03,p.z+tz];
    b.face(tint,3,[p.x,y,p.z],[p.x+sx,y+.015,p.z+sz],tip);
    b.face(tint,3,[p.x,y,p.z],tip,[p.x-sx,y+.015,p.z-sz]);
  };
  for(let i=0;i<10;i++)leafAt((rand()-.5)*.4,(rand()-.5)*.68,rand()*TAU,.07+rand()*.07,.014+rand()*.012);
  for(const bloom of TULIP_BLOOMS){
    const p=world(bloom.u,bloom.v),h=bloom.h;
    const lean=(rand()-.5)*.03,leanZ=(rand()-.5)*.03;
    b.beam(stem[(rand()*stem.length)|0],[p.x,p.y,p.z],[p.x+lean,p.y+h-.012,p.z+leanZ],.009,.009,3,4);
    leafAt(bloom.u+(rand()-.5)*.09,bloom.v+(rand()-.5)*.09,rand()*TAU,.06+rand()*.04,.012);
    const tx=p.x+lean,tz=p.z+leanZ,ty=p.y+h-.006,base=[tx,ty,tz];
    const cup=bloom.kind==='cream'?cream:bloom.kind==='pink'?pink:red;
    const rimTint=edge[(rand()*edge.length)|0],rot=rand()*TAU;
    // A pale outer petal with a smaller, taller coloured cup inside it: a short
    // red/pink or cream bloom whose rim keeps a worn pale edge.
    for(let i=0;i<5;i++){
      const a=rot+i*TAU/5,spread=TAU/10*.78;
      for(const [radius,rise,tint] of [[.046,.042,rimTint],[.030,.058,cup[(rand()*cup.length)|0]]]){
        b.face(tint,3,base,
          [tx+Math.cos(a-spread)*radius,ty+rise,tz+Math.sin(a-spread)*radius],
          [tx+Math.cos(a+spread)*radius,ty+rise,tz+Math.sin(a+spread)*radius]);
      }
    }
    if(bloom.kind==='cream')b.face(0xf1e6c8,3,base,[tx-.008,ty+.061,tz-.006],[tx+.008,ty+.061,tz+.006]);
  }
  // A few damp clods inside the border and one loose chip outside it.
  for(let i=0;i<6;i++){
    const p=world((rand()-.5)*.5,(rand()-.5)*.76);
    b.box(soil[(rand()*soil.length)|0],p.x,p.y+.018,p.z,.035+rand()*.035,.02+rand()*.015,.03+rand()*.03,0,rand()*3,0,3);
  }
  const chip=world(.34,-.45);
  b.box(stone[2],chip.x,chip.y+.025,chip.z,.12,.04,.09,0,rand()*3,.1,3);
}

// Leaning timber waymarker at the fork: faded cloth strip and a notched arrow board.
function forkPost(b,rand){
  const {x,z}=LANDMARKS.forkPost,y0=ground(x,z);
  for(let i=0;i<4;i++)b.box(masonry[i%6],x+(rand()-.5)*.22,y0+.07+i*.015,z+(rand()-.5)*.22,.3+rand()*.16,.14,.28+rand()*.16,0,rand()*2,0,3);
  const base=[x,y0+.06,z],top=[x+.16,y0+2.2,z-.08];
  b.beam(0x6a5743,base,top,.12,.11,2);
  b.beam(0x4c4a47,[x+.07,y0+1.3,z-.05],[x+.1,y0+1.36,z-.055],.155,.15,1);
  // Arrow board pointing up the east bench.
  const ay=Math.atan2(EAST_PATH[2][0]-x,EAST_PATH[2][1]-z);
  b.box(0x8a7452,x+.38,y0+1.86,z+.02,.06,.17,.6,0,-ay+.5,0,2);
  b.face(0x8a7452,2,[x+.33,y0+1.8,z],[x+.33,y0+1.92,z],[x+.33,y0+1.87,z+.3]);
  b.box(0x6d5b45,x+.06,y0+1.74,z-.02,.72,.1,.09,0,-ay+.6,0,2);
  // Faded ochre cloth tied under the crosspiece.
  const cx=x-.2,cy=y0+1.66,cz=z;
  b.face(0x9a7d4d,3,[cx,cy,cz],[cx+.19,cy+.02,cz+.03],[cx+.13,cy-.3,cz+.1]);
  b.face(0x9a7d4d,3,[cx+.19,cy+.02,cz+.03],[cx+.25,cy-.24,cz+.14],[cx+.13,cy-.3,cz+.1]);
  b.face(0x857049,3,[cx+.13,cy-.3,cz+.1],[cx+.25,cy-.24,cz+.14],[cx+.17,cy-.46,cz+.05]);
}

// Cut slate stack left by the quarry on the east terrace.
function slateStack(b,rand){
  const {x,z}=LANDMARKS.slateStack,y0=ground(x,z);
  for(let i=0;i<13;i++){
    const t=i/12;
    b.box(slate[i%6],x+(rand()-.5)*.12-i*.012,y0+.05+i*.07,z+(rand()-.5)*.14+(i%3-1)*.03,.98-(i%4)*.05,.064,.62-(i%3)*.04,(rand()-.5)*.05,(rand()-.5)*.34,(rand()-.5)*.05,0);
  }
  b.box(slate[1],x+.5,y0+.3,z-.22,.08,.8,.56,0,.4,.2,0);
  b.box(slate[3],x-.62,y0+.22,z+.16,.09,.6,.48,0,-.5,-.24,3);
  b.box(0x5c4b3a,x-.2,y0+.93,z+.06,1.05,.07,.09,0,.42,.06,2);
  for(let i=0;i<8;i++)b.box(slate[i%6],x+(rand()-.5)*1.9,y0+.06,z+(rand()-.5)*1.5,.3+rand()*.34,.09+rand()*.07,.24+rand()*.28,rand()*.3,rand()*3,rand()*.3,0);
}

// Broken scrap hopper on the downhill lip of the bench.
function scrapCart(b,rand){
  const {x,z}=LANDMARKS.scrapCart,y0=ground(x,z);
  const tan=pathPoint('slate',28.0,0),yaw=Math.atan2(tan.tx,tan.tz);
  b.at(x,y0,z,yaw);
  // Chassis and tipped bed.
  b.box(0x3f454a,0,.42,-.05,1.0,.09,1.5,.08,0,.05,1);
  b.box(0x7a4230,0,.82,-.02,1.02,.09,1.42,.24,.04,.16,1);
  for(const side of [-1,1])for(let i=0;i<3;i++)
    b.box(i===1?0x8a5136:0x74412f,side*(.5-i*.035),.7-.02*i,-.46+i*.45,.055,.3,.4,.12,0,side*.24,1);
  b.box(0x82492f,0,.68,.68,.96,.32,.06,.2,0,0,1);
  // Axle and one remaining wheel.
  b.box(0x33373b,0,.36,.3,1.06,.07,.07);
  for(const side of [-1,1])b.cyl(0x2f3337,side*.55,.36,.3,.34,.09,12,0,0,Math.PI/2,1);
  for(const side of [-1,1])b.cyl(0x7a4c30,side*.605,.36,.3,.11,.035,10,0,0,Math.PI/2,1);
  // Drawn shafts, one snapped.
  b.beam(0x5d5147,[-.4,.52,.72],[-.28,1.0,1.6],.055,.05,2);
  b.beam(0x5d5147,[.4,.52,.72],[.5,.62,1.06],.055,.05,2);
  // Half-collapsed scrap load.
  b.box(0x6d777d,0,.94,.05,.76,.05,.86,.2,0,.1,1);
  b.box(0x9a6238,-.1,1.0,-.1,.6,.045,.62,.34,.3,.14,1);
  b.beam(0x4a5055,[-.46,.6,-.5],[.46,.74,-.1],.07,.07,1);
  b.at();
  // The missing wheel lies half buried downhill.
  b.cyl(0x34383c,x+.62,y0+.07,z-.5,.34,.09,12,.12,.3,.1,1);
  b.cyl(0x7a4c30,x+.62,y0+.1,z-.5,.11,.035,10,.12,.3,.1,1);
  for(let i=0;i<5;i++)b.box(scrap[(rand()*scrap.length)|0],x+(rand()-.5)*1.6,y0+.06,z+(rand()-.5)*1.5,.3+rand()*.3,.06+rand()*.06,.24+rand()*.26,rand()*.3,rand()*3,rand()*.3,1);
}

// Stacked stone cairn on the ridge shoulder, readable from the gate.
function cairn(b,rand){
  const {x,z}=LANDMARKS.cairn,y0=ground(x,z);
  let y=y0;
  const layers=[[1.02,.24,.86,.0],[.88,.22,.74,.02],[.74,.2,.62,-.02],[.6,.19,.52,.03],[.46,.17,.4,-.03],[.32,.15,.3,.02]];
  for(const [w,h,d,ox] of layers){
    b.box(rand()<.3?moss:ridgeStone[(rand()*4)|0],x+ox+(rand()-.5)*.05,y+h*.5,z+(rand()-.5)*.06,w,h,d,(rand()-.5)*.07,rand()*3,(rand()-.5)*.07,0);
    y+=h*.93;
  }
  b.box(ridgeStone[0],x+.02,y+.07,z,.24,.15,.22,.12,rand()*3,.1,0);
  for(let i=0;i<5;i++)b.box(ridgeStone[i%4],x+(rand()-.5)*1.5,y0+.06,z+(rand()-.5)*1.3,.22+rand()*.26,.12+rand()*.1,.2+rand()*.22,rand()*.3,rand()*3,rand()*.3,0);
}

// Fallen cedar on the upper slope beside the ridge track, roots torn up.
function fallenTrunk(b,rand){
  const {x,z,yaw,length}=LANDMARKS.fallenTrunk,dx=Math.sin(yaw),dz=Math.cos(yaw);
  const ax=x-dx*length*.5,az=z-dz*length*.5,bx=x+dx*length*.5,bz=z+dz*length*.5;
  const ay=ground(ax,az)+.27,by=ground(bx,bz)+.26;
  b.beam(0x5e4d3c,[ax,ay,az],[bx,by,bz],.52,.5,2,8);
  for(const t of [.16,.4,.66,.9]){
    const px=ax+(bx-ax)*t,pz=az+(bz-az)*t,py=ay+(by-ay)*t;
    b.beam(0x4a3d31,[px-dx*.04,py,pz-dz*.04],[px+dx*.04,py,pz+dz*.04],.56,.54,2,8);
  }
  // Root plate at the torn-up end.
  for(let i=0;i<7;i++){
    const a=i*.9+.25,len=.7+rand()*.55;
    b.box(i%3?0x4b4035:0x554739,ax-dx*.2+Math.cos(a)*len*.45,ay-.05+Math.sin(a)*len*.34,az-dz*.2+Math.sin(a)*len*.42,
      len,.085,.24+rand()*.16,0,-yaw+(rand()-.5)*.3,a*.55,2);
  }
  // A snapped bough and a moss strip on the trunk.
  b.beam(0x584838,[x+dx*.5,ground(x,z)+.22,z+dz*.5],[x+dx*1.5,ground(x,z)+.3,z+dz*1.5-.75],.13,.12,2,6);
  b.box(moss,x-dx*.3,ground(x,z)+.5,z-dz*.3,.44,.05,.7,0,yaw,0,3);
  b.box(0x6a5a45,bx+dx*.2,by+.05,bz+dz*.2,.62,.34,.08,0,yaw+1.3,.2,2);
}

// Lower haul shelf: compacted stone lane with worn ruts, a kerb over the drop,
// and a short retaining bank under the cutting. Art only — the kerb is low
// enough to cross, so it never adds a collision the survey has to clear.
function shelfLane(b,rand){
  const len=PATH_LENGTH.shelf;
  const dusty=[0x8a7a62,0x94836a,0x7f725d,0x9b8a6f,0x857863,0x6f6554];
  const kerb=[0x6f7884,0x7d8693,0x646d78,0x8a929d,0x59626c];
  // Trodden middle: overlapping flat pats, thinner at the shoulders.
  for(let s=1.0;s<len-1.0;s+=.5){
    for(const base of [-1.55,-.75,.05,.85,1.6]){
      const lat=base+(rand()-.5)*.34;
      if(Math.abs(lat)>1.95||rand()<.26)continue;
      const p=pathPoint('shelf',s+(rand()-.5)*.26,lat);
      const nx=p.tz,nz=-p.tx,w=.62+rand()*.44,l=.66+rand()*.4,a=(rand()-.5)*.4,ca=Math.cos(a),sa=Math.sin(a);
      const pt=(u,v)=>{const uu=u*ca-v*sa,vv=u*sa+v*ca,x=p.x+p.tx*uu+nx*vv,z=p.z+p.tz*uu+nz*vv;return [x,ground(x,z)+.036+.02*rand(),z]};
      faceAt(b,dusty[(rand()*dusty.length)|0],3,[pt(-l*.46,-w*.44),pt(l*.1,-w*.5),pt(l*.5,-w*.1),pt(l*.36,w*.46),pt(-l*.4,w*.4)]);
    }
  }
  // Two wheel ruts, worn darker and slightly sunken.
  for(let s=1.4;s<len-1.6;s+=.82){
    for(const lat of [-.86,.86]){
      const p=pathPoint('shelf',s,lat+(rand()-.5)*.1),nx=p.tz,nz=-p.tx;
      const pt=(u,v)=>{const x=p.x+p.tx*u+nx*v,z=p.z+p.tz*u+nz*v;return [x,ground(x,z)+.052,z]};
      faceAt(b,rand()<.5?0x6b6050:0x746857,3,[pt(-.4,-.19),pt(.4,-.2),pt(.42,.16),pt(-.38,.18)]);
    }
  }
  // Half-buried kerb blocks on the downhill lip, so the drop reads in the
  // follow camera. They sit just outside the treaded lane.
  for(let s=1.2;s<len-2.2;s+=1.05){
    const lat=2.28+rand()*.3,p=pathPoint('shelf',s+(rand()-.5)*.2,lat),y=ground(p.x,p.z);
    const yaw=Math.atan2(p.tx,p.tz)+(rand()-.5)*.4;
    b.box(kerb[(rand()*kerb.length)|0],p.x,y+.09+rand()*.06,p.z,.46+rand()*.34,.24+rand()*.2,.34+rand()*.26,.1+rand()*.16,yaw,.14+rand()*.2,0);
    if(rand()<.3)b.box(kerb[(rand()*kerb.length)|0],p.x+.16,y+.05,p.z+.1,.3,.12,.26,0,yaw,0,0);
  }
  // Short retaining bank on the uphill side: two uneven courses of slate with
  // scree gathered at the foot. Low blocks only; nothing blocks the lane.
  for(let s=1.6;s<len-2.6;s+=.72){
    if(rand()<.18)continue;
    const lat=-(2.62+rand()*.42),p=pathPoint('shelf',s,lat),y=ground(p.x,p.z);
    const yaw=Math.atan2(p.tx,p.tz)+(rand()-.5)*.24;
    b.box(kerb[(rand()*kerb.length)|0],p.x,y+.22+rand()*.1,p.z,.34+rand()*.28,.4+rand()*.34,.56+rand()*.3,(rand()-.5)*.14,yaw,(rand()-.5)*.2,0);
    if(rand()<.42)b.box(kerb[(rand()*kerb.length)|0],p.x-.12,y+.58+rand()*.12,p.z,.28+rand()*.2,.24+rand()*.18,.44,.06,yaw,.1+rand()*.14,0);
    if(rand()<.4){const sx=p.x+p.tz*.5,sz=p.z-p.tx*.5;b.box(dusty[(rand()*dusty.length)|0],sx,ground(sx,sz)+.06,sz,.3+rand()*.24,.09,.24+rand()*.2,rand()*.3,rand()*3,rand()*.3,3);}
  }
  // A timber-lined drain crosses under the lane once, with a grated mouth.
  {
    const p=pathPoint('shelf',len*.62,0),y=ground(p.x,p.z),yaw=Math.atan2(p.tx,p.tz);
    b.at(p.x,y,p.z,yaw);
    for(const side of [-1,1])b.box(0x4e4335,0,.05,side*2.05,1.5,.16,.13,0,0,0,2);
    b.box(0x3c3a37,0,.06,0,1.32,.1,.2,0,0,0,1);
    for(let i=-3;i<=3;i++)b.box(0x565a5c,i*.16,.14,0,.07,.05,.18,0,0,0,1);
    b.at();
  }
  // A painted band and a couple of spoil heaps mark the south fork where the
  // shelf leaves the cutting. Painted, not glowing.
  {
    const p=pathPoint('shelf',2.1,-2.5),y=ground(p.x,p.z),yaw=Math.atan2(p.tx,p.tz);
    b.box(0x8e5f3d,p.x,y+.3,p.z,.5,.34,.9,.1,yaw,.12,2);
    b.box(0xa5764d,p.x,y+.52,p.z,.42,.1,.6,0,yaw,0,2);
  }
  for(let i=0;i<9;i++){
    const s=3.4+rand()*(len-7),lat=-(2.2+rand()*.9),p=pathPoint('shelf',s,lat),y=ground(p.x,p.z);
    b.box(dusty[(rand()*dusty.length)|0],p.x,y+.08,p.z,.28+rand()*.3,.1+rand()*.1,.24+rand()*.26,rand()*.3,rand()*3,rand()*.3,3);
  }
}

// Survey mark on the bank between the cutting and the lower shelf.
function shelfMark(b,rand){
  const {x,z}=LANDMARKS.shelfMark,y0=ground(x,z);
  for(let i=0;i<4;i++)b.box(masonry[i%6],x+(rand()-.5)*.24,y0+.06+i*.012,z+(rand()-.5)*.24,.34+rand()*.16,.13,.3+rand()*.16,0,rand()*2,0,3);
  const lean=.11,base=[x,y0+.08,z],top=[x+lean+.05,y0+1.98,z-.06];
  b.beam(0x6b5844,base,top,.11,.1,2);
  b.box(0x8e5f3d,top[0],y0+1.86,top[2],.145,.16,.145,0,.3,.06,2);
  b.box(0xa5764d,top[0],y0+1.6,top[2],.12,.09,.5,0,.42,.04,2);
  b.face(0x9a7d4d,3,[x-.15,y0+1.52,z+.02],[x+.05,y0+1.54,z+.03],[x-.03,y0+1.22,z+.1]);
}

// Small hand winch on the uphill bank, rope running up to the cutting.
function shelfWinch(b,rand){
  const {x,z}=LANDMARKS.shelfWinch,y0=ground(x,z);
  const yaw=Math.atan2(EAST_PATH[3][0]-x,EAST_PATH[3][1]-z);
  b.at(x,y0,z,yaw);
  for(const side of [-1,1])b.box(0x4f4436,side*.33,.28,.5,.1,.56,.12,.06,0,side*.06,2);
  b.box(0x5b4c3b,0,.54,.5,.82,.1,.14,0,0,0,2);
  b.cyl(0x6d5236,0,.44,.5,.15,.62,10,0,0,Math.PI/2,2);
  b.cyl(0x3f4448,0,.44,.5,.055,.72,8,0,0,Math.PI/2,1);
  b.beam(0x4a3f33,[-.28,.5,.62],[-.5,.9,1.4],.05,.05,2);
  b.beam(0x4a3f33,[.28,.5,.62],[.42,.82,1.34],.05,.05,2);
  b.at();
  // Rope and a slate block hanging at the top of the bank.
  const top=pathPoint('slate',22.0,2.1);
  b.beam(0x7b705c,[x,y0+.6,z+1.2],[top.x,ground(top.x,top.z)+.4,top.z],.035,.035,1);
  const bx=x+(top.x-x)*.72,bz=z+1.2+(top.z-z-1.2)*.72;
  b.box(slate[2],bx,ground(bx,bz)+.34,bz,.55,.28,.4,.12,.6,.08,0);
}

function outcrops(b,rand){
  const boulder=[0x8b8078,0x9d9082,0x7c746e,0x8e8275],ribs=[0x7c8798,0x8d99aa,0x6c7686,0x99a3b1,0x76818f];
  for(const o of OUTCROPS){
    const colors=o.rock==='slate'?ribs:boulder;
    rock(b,rand,o.x,ground(o.x,o.z)-o.h*.33,o.z,o.r,o.h*1.22,colors,o.rock==='slate'?8:7,1,false);
  }
  // A few loose slate blocks beneath the east ribs.
  for(const o of OUTCROPS.filter(o=>o.rock==='slate'))for(let i=0;i<4;i++){
    const a=rand()*6.28,d=o.r*.7+rand()*.5,x=o.x+Math.cos(a)*d,z=o.z+Math.sin(a)*d;
    b.box(slate[i%6],x,ground(x,z)+.14,z,.34+rand()*.36,.24+rand()*.26,.28+rand()*.3,rand()*.4,rand()*3,rand()*.4,0);
  }
}

export function outskirtsArt(b){
  const rand=rng(742619);
  b.at();
  oldStreetTail(b,rand);
  slateBench(b,rand);
  shelfLane(b,rand);
  ridgeTrack(b,rand);
  gateWall(b,rand);
  churchyardTulips(b);
  forkPost(b,rand);
  slateStack(b,rand);
  scrapCart(b,rand);
  shelfMark(b,rand);
  shelfWinch(b,rand);
  cairn(b,rand);
  fallenTrunk(b,rand);
  outcrops(b,rand);
  b.at();
}
